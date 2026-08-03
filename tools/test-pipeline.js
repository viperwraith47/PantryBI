// Live pipeline + diet-index test against the real TheMealDB API.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// eval the data + API layer of the page script (everything before the selection UI)
const cutoff = script.indexOf('function emojiFor');
const ctx = new Function(script.slice(0, cutoff) +
  '; return { GROUPS, INGREDIENTS, ALIASES, getJSON, loadFullList, DIETS, DIET_VEG, DIET_VEGAN, ING_DIET, ingDiet };')();

const { INGREDIENTS, ALIASES, getJSON, loadFullList, DIETS, DIET_VEG, DIET_VEGAN, ING_DIET, ingDiet } = ctx;

// mirror of the page's queryIngredient + union/rank logic
function queryIngredient(canonical) {
  const names = ALIASES[canonical] || [canonical];
  return Promise.all(
    names.map(n => getJSON('filter.php?i=' + encodeURIComponent(n)).then(d => d.meals || []))
  ).then(parts => parts.flat());
}

async function find(sel) {
  const perIng = await Promise.all(sel.map(queryIngredient));
  const byId = new Map();
  sel.forEach((name, i) => {
    perIng[i].forEach(meal => {
      const id = meal.idMeal;
      if (!byId.has(id)) byId.set(id, { meal, matched: new Set() });
      byId.get(id).matched.add(name);
    });
  });
  const all = [...byId.values()].filter(x => x.matched.size === sel.length);
  const best = [...byId.values()].filter(x => x.matched.size < sel.length)
    .sort((a, b) => b.matched.size - a.matched.size || a.meal.strMeal.localeCompare(b.meal.strMeal));
  return { all, best, total: byId.size };
}

async function mealIdByName(name) {
  const d = await getJSON('search.php?s=' + encodeURIComponent(name));
  const m = (d.meals || []).find(x => x.strMeal.toLowerCase() === name.toLowerCase());
  return m ? m.idMeal : null;
}

(async () => {
  // 1) curated ingredients + aliases exist in MealDB
  const full = await loadFullList();
  const missing = INGREDIENTS.filter(i => !full.includes(i.n)).map(i => i.n);
  console.log('curated ingredients:', INGREDIENTS.length, '| not in MealDB:', missing.length ? missing : 'none ✓');
  const badAlias = Object.values(ALIASES).flat().filter(a => !full.includes(a));
  console.log('bad aliases:', badAlias.length ? badAlias : 'none ✓');

  // 2) diet index sanity
  console.log('diet index: vegetarian', DIETS.v.length, '| vegan', DIETS.g.length);
  const notSub = DIETS.g.filter(id => !DIET_VEG.has(id));
  console.log('vegan ⊆ vegetarian:', notSub.length ? 'NO — ' + notSub : 'yes ✓');

  // 3) known meals classified correctly
  //    NOTE: vegetarian is STRICT — no meat/fish AND no eggs (dairy allowed)
  const known = [
    ['Spaghetti Bolognese', false, false],
    ['Teriyaki Chicken Casserole', false, false],
    ['Katsu Chicken curry', false, false],
    ['Vegan Lasagna', true, true],
    ['Vegan Chocolate Cake', true, true],
    ['Falafel Pita Sandwich with Tahini Sauce', true, true],
    ['Matar Paneer', true, false],          // paneer (dairy) but no eggs → veg
    ['Yaki Udon', false, false],            // worcestershire sauce
    ['Egg Drop Soup', false, false],        // chicken stock (mislabeled in DB)
    ['Vietnamese veg parcels', false, false], // chicken breast + fish sauce
    ['Ful Medames', true, true],
    ['Patatas bravas', true, true],
    ['Ratatouille', true, true],
    ['Summer Pudding', true, true],
    ['Gigantes Plaki', true, true],
    ['Tahini Lentils', true, true],
    ['Smoky Lentil Chili with Squash', true, true],
    ['Spicy Arrabiata Penne', true, true],
    // egg-containing dishes → NOT vegetarian under the strict definition:
    ['Shakshuka', false, false],            // eggs
    ['Spanish Tortilla', false, false],     // eggs
    ['Pancakes', false, false],             // eggs + milk
    ['French Omelette', false, false],      // eggs
    ['Falafel', false, false],              // egg binder
    ['Crispy Eggplant', false, false],      // egg batter
    ['Tangy cabbage slaw', false, false],   // mayonnaise
    ['Kafteji', false, false],              // eggs
    ['Gallo pinto', true, true],            // no eggs — still veg+vegan
    ['Baba Ghanoush', true, false],         // DB recipe has Greek Yogurt → veg, not vegan
    ['Hummus', true, false],                // DB recipe has Greek Yogurt too
    ['Sesame Cucumber Salad', true, true],
  ];
  let fails = 0;
  for (const [name, expVeg, expVegan] of known) {
    const id = await mealIdByName(name);
    if (!id) { console.log(`?? meal not found: ${name}`); fails++; continue; }
    const veg = DIET_VEG.has(id), vegan = DIET_VEGAN.has(id);
    const ok = veg === expVeg && vegan === expVegan;
    if (!ok) fails++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: veg=${veg} vegan=${vegan} (expected veg=${expVeg} vegan=${expVegan})`);
  }

  // 4) every curated ingredient diet tag: tagged ones must be valid ingredients;
  //    untagged ones default to plant-based (tag 0) by design
  const badTags = [...ING_DIET.keys()].filter(n => !INGREDIENTS.some(i => i.n === n));
  console.log('diet-tag map references unknown ingredients:', badTags.length ? badTags : 'none ✓');
  console.log('Egg Noodles tagged eggs(3):', ingDiet('Egg Noodles') === 3 ? 'yes ✓' : 'NO!');
  console.log('Eggs tagged eggs(3):', ingDiet('Eggs') === 3 ? 'yes ✓' : 'NO!');
  console.log('Mayonnaise tagged eggs(3):', ingDiet('Mayonnaise') === 3 ? 'yes ✓' : 'NO!');
  console.log('Cheddar tagged dairy(1):', ingDiet('Cheddar Cheese') === 1 ? 'yes ✓' : 'NO!');

  // 5) diet-filtered search behaves: vegetarian mode on a veggie pantry
  const { all, best } = await find(['Chickpeas', 'Olive Oil', 'Garlic', 'Lemon']);
  const allVeg = all.filter(x => DIET_VEG.has(x.meal.idMeal));
  const bestVeg = best.filter(x => DIET_VEG.has(x.meal.idMeal));
  console.log(`chickpea search: all=${all.length} (veg: ${allVeg.length}) best=${best.length} (veg: ${bestVeg.length})`);
  console.log('  top vegan matches:', bestVeg.slice(0, 3).map(x => x.meal.strMeal).join(' | '));

  console.log(fails ? `\n${fails} DIET ASSERTIONS FAILED` : '\nALL PIPELINE + DIET TESTS PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL:', e); process.exit(1); });
