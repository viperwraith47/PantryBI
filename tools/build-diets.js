#!/usr/bin/env node
/*
 * build-diets.js — regenerates the vegan/vegetarian meal index for Pantry to Plate.
 *
 * Enumerates every meal in TheMealDB (search.php?f=a..z, which returns full
 * meal objects incl. ingredient lists), classifies each meal by scanning its
 * ingredient list for animal products, and writes diets.json:
 *
 *   { "v": [mealId, ...], "g": [mealId, ...] }   // v = vegetarian, g = vegan (g ⊂ v)
 *
 * Run:  node tools/build-diets.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const API = 'https://www.themealdb.com/api/json/v1/1';

/* ---------- fetch helpers ---------- */
async function getJSON(path) {
  const res = await fetch(API + '/' + path);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + path);
  return res.json();
}
async function getJSONRetry(path, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try { return await getJSON(path); }
    catch (e) { if (i === tries - 1) throw e; await new Promise(r => setTimeout(r, 2500 * (i + 1))); }
  }
}

/* ---------- classification ----------
 * A meal is:
 *   - NOT vegetarian if any ingredient is (part of) an animal or animal
 *     product that implies slaughter — meat, poultry, fish, shellfish, organ
 *     meats, gelatin, lard/suet, meat stocks, worcestershire (anchovy) etc. —
 *     OR contains eggs (strict no-egg vegetarian; dairy is allowed).
 *   - NOT vegan if additionally any ingredient is animal-derived: dairy,
 *     eggs, honey, ghee, mayonnaise, etc.
 * Ingredient names are matched with word boundaries (plural-safe) plus a
 * substring list for compounds. Allowlists protect look-alike plant foods:
 * peanut butter, egg plant, butter beans, butternut squash, coconut milk,
 * cream of tartar, goats cheese (only shields the FLESH check — 'cheese'
 * still triggers the vegan check), vegetable stock, beef tomatoes, flax
 * eggs, vegan mayonnaise, etc.
 */

const ALLOW_FLESH = new Set([
  'goats cheese','goat cheese',"goat's cheese",'goat milk','goat milk powder',"goat's milk",'goat yogurt',
  'beef tomatoes','beef tomato','beefsteak tomato','beefsteak tomatoes',
  'vegetable stock','vegetable stock cube','veg stock','veg stock cube','vegetable broth',
  'onion gravy','mushroom gravy','vegetable gravy',
  'veggie burger','bean burger','meat substitute','meat alternative',
  'hamburger','hamburgers','artichoke heart','artichoke hearts','hearts of palm',
  'kidney beans','kidney bean','egg plant','egg plants','flax egg','flax eggs',
  'mushroom ketchup','buffalo sauce','buffalo hot sauce','buffalo wing sauce',
  'jackfruit','seitan','tempeh','tofu','vegan sausage','veggie sausage','plant based sausage',
]);

const ALLOW_VEGAN = new Set([
  'peanut butter','crunchy peanut butter','smooth peanut butter','almond butter','cashew butter',
  'cocoa butter','shea butter','apple butter','mango butter','soy butter','nut butter','seed butter',
  'butter beans','butter bean','butternut squash','butternut','buttercup squash',
  'kidney beans','kidney bean','egg plant','egg plants','flax egg','flax eggs',
  'coconut milk','coconut cream','creamed coconut','coconut butter',
  'almond milk','soya milk','soy milk','oat milk','rice milk','cashew milk','hemp milk','coconut milk powder',
  'coconut yogurt','soy yogurt','soya yogurt','oat yogurt','cashew yogurt','vegan yogurt',
  'cream of tartar','honeydew','honeydew melon','chia egg','chia eggs',
  'vegan butter','plant butter','vegan cheese','vegan milk','vegan cream','vegan mayonnaise','vegan mayo',
  'vegan chocolate','dairy free','dairy-free','aquafaba','vegan custard','vegan ice cream',
  'oat cream','soy cream','coconut whipped cream','coconut yoghurt','non dairy','nondairy',
]);

const FLESH_WORDS = [
  'meat','beef','chicken','pork','lamb','mutton','goat','turkey','duck','goose','quail',
  'venison','rabbit','hare','bison','buffalo','elk','veal','bacon','ham','sausage','salami',
  'chorizo','prosciutto','pancetta','pepperoni','andouille','bratwurst','kielbasa','bologna',
  'mortadella','gammon','lardon','fish','salmon','tuna','cod','haddock','prawn','shrimp','crab',
  'lobster','mussel','squid','octopus','oyster','clam','scallop','anchovy','sardine','mackerel',
  'trout','bass','halibut','herring','eel','caviar','roe','codfish','monkfish','cuttlefish',
  'crayfish','abalone','snail','frog','tripe','sweetbread','gizzard','tongue','liver','kidney',
  'heart','oxtail','stock','broth','bouillon','gravy','gelatin','gelatine','lard','suet',
  'tallow','dripping','bone','marrow','ribs','pigeon','squab','grouse','pheasant','partridge',
  'ostrich','giblets','offal','trotters','chitterlings','crawfish','marshmallow','prawn',
];

const FLESH_SUBSTR = [
  'worcestershire','mincemeat','meatball','meatloaf','black pudding','white pudding','haggis',
  'fish sauce','oyster sauce','shrimp paste','anchovy','caesar','pancetta','mortadella',
  'bratwurst','andouille','prosciutto','chorizo','salami','pepperoni','bologna','kielbasa',
  'duck fat','chicken fat','lamb fat','beef fat','goat meat','chicken liver','beef kidney',
  'ham bone','bone broth','oxtail','tripe','sweetbread','gizzard','chitterlings','snail','frog',
  'caviar','trotters','gammon','scampi','calamari','surimi','jelly bean','jelly beans',
  'stock cube','stock cubes','pate','ham hock','pork hock','bacon bits','pork belly',
];

const VEGAN_WORDS = [
  'egg','milk','butter','cheese','cream','yogurt','yoghurt','honey','buttermilk','curd','whey',
  'casein','mayonnaise','mayo','ghee','parmesan','mozzarella','feta','ricotta','mascarpone',
  'halloumi','brie','camembert','gouda','stilton','cheddar','provolone','pecorino','manchego',
  'gruyere','emmental','chevre','nutella','custard','meringue',
  'paneer','burrata','fontina','taleggio','raclette','bocconcini','labneh','kefir','skyr',
  'quark','gelato',
];

const VEGAN_SUBSTR = [
  'egg white','egg yolk','egg wash','egg noodle','creme fraiche','milk chocolate','white chocolate',
  'chocolate chip','buttercream','butter icing','butterscotch','white sauce','dulce de leche',
  'honeycomb','yorkshire pudding','tapioca pudding' /* has milk */,'chocolate pudding' /* usually dairy */,
  'aioli','hollandaise','bearnaise','omelette','omelet','quiche','egg roll','egg rolls',
];

/* Egg-specific check for the (strict, no-egg) vegetarian definition.
   'egg plant' / 'flax egg' / 'chia egg' are plant-based — shielded via ALLOW_VEGAN. */
const EGG_WORDS = ['egg'];
const EGG_SUBSTR = [
  'egg white','egg yolk','egg wash','egg noodle','egg roll','egg rolls',
  'mayonnaise','mayo','meringue','custard','aioli','hollandaise','bearnaise',
  'omelette','omelet','quiche','yorkshire pudding',
];

function wordRe(words) {
  const parts = words.map(w => (w.endsWith('s') ? w : w + 's?'));
  return new RegExp('\\b(?:' + parts.join('|') + ')\\b');
}
const RE_FLESH = wordRe(FLESH_WORDS);
const RE_VEGAN = wordRe(VEGAN_WORDS);
const RE_EGG = wordRe(EGG_WORDS);

function classify(ingredients) {
  let flesh = false, egg = false, animal = false;
  for (const raw of ingredients) {
    const ing = (raw || '').trim().toLowerCase();
    if (!ing) continue;
    if (!flesh && !ALLOW_FLESH.has(ing)) {
      if (RE_FLESH.test(ing) || FLESH_SUBSTR.some(s => ing.includes(s))) { flesh = true; }
    }
    if (!egg && !ALLOW_VEGAN.has(ing)) {
      if (RE_EGG.test(ing) || EGG_SUBSTR.some(s => ing.includes(s))) { egg = true; }
    }
    if (!animal && !ALLOW_VEGAN.has(ing)) {
      if (RE_VEGAN.test(ing) || VEGAN_SUBSTR.some(s => ing.includes(s))) { animal = true; }
    }
    if (flesh && animal) break;
  }
  return { flesh, egg, animal };
}

const CAT_NO_VEG = new Set(['Beef', 'Chicken', 'Pork', 'Lamb', 'Goat', 'Seafood']);

function classifyMeal(m) {
  const cat = m.strCategory || '';
  const ings = Array.from({ length: 20 }, (_, i) => m['strIngredient' + (i + 1)]).filter(Boolean);
  const { flesh, egg, animal } = classify(ings);
  /* Categories like Beef/Chicken/Seafood are authoritative: those meals are
     never vegetarian. Everything else (incl. the DB's "Vegetarian" label,
     which is sometimes wrong — e.g. recipes with chicken stock or lard) is
     decided by the ingredient scan.
     Vegetarian = no meat/fish/seafood AND no eggs (strict, no-egg). Dairy
     stays allowed — that's what distinguishes it from vegan. */
  const isVeg = CAT_NO_VEG.has(cat) ? false : (!flesh && !egg);
  const isVegan = cat === 'Vegan' ? true : (isVeg && !flesh && !animal);
  return { isVeg, isVegan };
}

if (require.main === module) { main(); }
module.exports = { classify, classifyMeal, CAT_NO_VEG };
async function main() {
  console.log('Fetching all meals (search.php?f=a..z)…');
  const byId = new Map();
  for (const ch of 'abcdefghijklmnopqrstuvwxyz') {
    const d = await getJSONRetry('search.php?f=' + ch);
    (d.meals || []).forEach(m => byId.set(m.idMeal, m));
    process.stdout.write(ch);
  }
  console.log('\n' + byId.size + ' meals fetched');

  const vegIds = [], veganIds = [];
  for (const m of byId.values()) {
    const { isVeg, isVegan } = classifyMeal(m);
    if (isVegan) veganIds.push(m.idMeal);
    if (isVeg) vegIds.push(m.idMeal);
  }

  const vSet = new Set(vegIds);
  const gSet = new Set(veganIds);
  const notSub = veganIds.filter(id => !vSet.has(id));

  console.log('vegetarian:', vegIds.length, '| vegan:', veganIds.length);
  console.log('vegan ⊄ vegetarian?', notSub.length ? notSub : 'no — good');

  const mislabeled = [...byId.values()].filter(m =>
    m.strCategory === 'Vegetarian' && !vSet.has(m.idMeal)).map(m => m.strMeal);
  console.log('DB-labeled Vegetarian but scan says non-veg (excluded): ' + mislabeled.length);
  mislabeled.forEach(n => console.log('   – ' + n));
  const veganCatMiss = [...byId.values()].filter(m => m.strCategory === 'Vegan' && !gSet.has(m.idMeal)).map(m => m.strMeal);
  console.log('Vegan-category meals NOT in vegan set:', veganCatMiss.length ? veganCatMiss : 'none — good');

  const sortNum = (a, b) => Number(a) - Number(b);
  const out = { v: [...vSet].sort(sortNum), g: [...gSet].sort(sortNum) };
  const outPath = path.join(__dirname, 'diets.json');
  fs.writeFileSync(outPath, JSON.stringify(out) + '\n');
  console.log('wrote diets.json (' + fs.statSync(outPath).size + ' bytes)');
}
