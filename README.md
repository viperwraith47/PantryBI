# 🍳 Pantry to Plate — Random Recipe Generator from Pantry Ingredients

A zero-dependency, single-file web app: check off the ingredients in your kitchen
and it queries a **live public recipe API** (TheMealDB — free, **no API key required**)
to serve up meals you can cook right now. Recipes are ranked by how many of your
pantry items they actually use, so the first card is almost always cookable tonight.

![stack](https://img.shields.io/badge/stack-vanilla%20HTML%2FCSS%2FJS-orange)

---

## ✨ Features

- **153-item pantry** organized into 9 groups (meat, seafood, dairy, produce,
  grains, beans/nuts/canned, condiments, spices, baking) — every name verified
  against the real MealDB ingredient list
- **🥦 Vegetarian / 🌱 Vegan toggle** — filter any search (or Surprise me) by
  diet. **Vegetarian is strict: no meat, fish, seafood *and no eggs***
  (dairy is allowed — that's what separates it from Vegan). Meals are
  classified by scanning their **actual ingredient lists**, not by the DB's
  category label (which is wrong for 33 recipes: "vegetarian" meals
  containing chicken stock, lard, bacon, pork or eggs are correctly excluded —
  e.g. Egg Drop Soup, Falafel, Shakshuka, Spanish Tortilla, "Crispy Eggplant").
  Non-compatible pantry chips get dimmed, and the app tells you exactly which
  picks can't match and offers to remove them
- **Multi-select checkboxes** — click anything you own; a sticky "In the pot"
  bar shows your running selection
- **Two match modes**: *Uses all N ingredients* (exact hits) and *Best matches*
  (near-misses ranked by coverage), with automatic fallback + friendly banner
- **Synonym-aware matching** — MealDB is inconsistent (`Lemon` vs `Lemons`,
  `Flour` vs `All purpose flour`), so each chip queries its aliases and unions
  the results for better recall
- **Custom ingredients** — type anything, get autocomplete suggestions from the
  full 992-ingredient MealDB index, and add it as your own chip
- **🎲 Surprise me** — three random recipes from the whole database
- **Recipe modal** — full ingredients list with amounts, step-by-step method,
  source link, and YouTube video; items you already own get a green ✓
- **Persistent selection** — your pantry and diet preference survive a page
  refresh (localStorage)
- **Responsive card grid** — auto-fills from 1 to 4+ columns; skeleton loaders,
  lazy images, keyboard/ARIA-friendly chips, dark warm theme

## 🧠 Intermediate skills demonstrated

| Skill | Where |
|---|---|
| **Consuming a public REST API** | `getJSON()` wrapper + `fetch()` calls to `filter.php`, `lookup.php`, `random.php`, `list.php` (with in-session cache, timeouts, error states) |
| **Filtering JSON arrays from multi-selects** | `findRecipes()` — `Promise.all` over selected ingredients, union of results into a `Map<mealId, {meal, matched:Set}>`, filtered by "uses all" vs "best match" |
| **Responsive card layouts** | CSS Grid `repeat(auto-fill, minmax(262px, 1fr))`, fluid `clamp()` type, mobile toolbar & modal breakpoints |

## 🔧 How it works

```
user checks ingredients
   → for each: GET filter.php?i=<name>           (meals containing it, union aliases)
   → merge into Map keyed by idMeal, tally matches per meal
   → split into exact matches (all selected) and near-misses (sorted by count)
   → render cards; on click: GET lookup.php?i=<id> for full recipe (cached)
```

All filtering, scoring, and ranking happens client-side on the JSON the API returns —
the "database query" is literally array methods (`filter`, `sort`, `Map`/`Set`).

## 🚀 Run it

No build step, no install, no key:

```bash
# either just double-click index.html, or serve it:
cd pantry-to-plate
python3 -m http.server 8000
# → open http://localhost:8000
```

> If you open the file directly, the page still works — TheMealDB sends
> `Access-Control-Allow-Origin: *`, so the browser may call it from any origin.

## 📁 Project structure

```
pantry-to-plate/
├── index.html          ← the entire app (HTML + CSS + JS, self-contained) — the ONLY file you need
├── README.md
└── tools/              ← optional maintenance scripts (not needed to run the app)
    ├── build-diets.js  ← regenerates the diet index from the live API
    ├── diets.json      ← the generated index (v=veg ids, g=vegan ids)
    └── test-pipeline.js← headless test: real search + diet logic against the live API
```

## 🌱 How the diet index works

`index.html` embeds a compact diet index (`DIETS`: 361 vegetarian + 100 vegan
meal ids, 3.7 KB) built by `build-diets.js`:

1. Enumerate **every** meal via `search.php?f=a..z` (789 meals, full ingredient
   lists included).
2. Classify each meal with a banned-word scan of its ingredients:
   - *flesh* (blocks vegetarian + vegan): meat, poultry, fish, shellfish, organ
     meats, gelatin, lard, meat stocks, Worcestershire, fish/oyster sauce…
   - *egg* (blocks vegetarian + vegan too): eggs, mayonnaise, meringue,
     custard, egg noodles, egg rolls…
   - *animal product* (blocks vegan only): dairy, honey, ghee…
   - smart allowlists protect look-alikes: peanut butter, egg plant, butter
     beans, butternut squash, coconut milk, cream of tartar, vegetable stock,
     beef tomatoes, goats cheese (still caught by the *cheese* rule), vegan
     butter, flax eggs, chia eggs…
3. Categories `Beef/Chicken/Pork/Lamb/Goat/Seafood` are treated as
   authoritative; the DB's "Vegetarian" label is **not** trusted.

To refresh the index after TheMealDB adds recipes:

```bash
node tools/build-diets.js          # writes tools/diets.json
# then re-inline it into index.html: replace the const DIETS = {...}; block
# with the new JSON (same format: {"v": [...], "g": [...]})
node tools/test-pipeline.js        # verify the app + diet logic against the live API
```

The classifier is also exported (`require('./tools/build-diets.js').classify`) so
`test-pipeline.js` verifies tricky cases like `Matar Paneer` (vegetarian, not
vegan), `Egg Drop Soup` (not vegetarian — chicken stock) and `Vegan Lasagna`.

## 🛠️ Troubleshooting

**"Couldn't reach the recipe database" when clicking Find recipes**

The app talks to TheMealDB over HTTPS using `fetch()`, so it needs network access:

1. **Embedded previews (most common cause):** if you're viewing the page inside
   a chat/file-viewer preview pane, that sandbox may block outbound network
   calls entirely — no code can work around that. **Open `index.html` in your
   own browser tab** (double-click the file, or `python3 -m http.server 8000`
   and visit `http://localhost:8000`).
2. **Connectivity fallback:** the page automatically retries through public
   CORS proxies (`allorigins`, then `codetabs`) if the direct call is blocked.
   A toast tells you when it had to use a proxy. These free proxies can be
   down from time to time — retrying later usually works.
3. **Diagnostics:** the error screen has a *Run diagnostics* button that probes
   every transport and shows the page URL, whether you're in an embedded
   iframe, and the exact HTTP result of each path. Paste its output into an
   issue if you need help.
4. TheMealDB is a free community API and occasionally throttles — wait a
   minute and retry.

## 🔄 Swapping in Spoonacular (optional)

The UI is API-agnostic. To use Spoonacular instead:

1. Get a free key at spoonacular.com/food-api.
2. Replace the API layer in `index.html`:
   - `getJSON(path)` → call `https://api.spoonacular.com/recipes/{path}&apiKey=YOUR_KEY`
   - `filter.php?i=x` → `complexSearch?includeIngredients=x&number=50`
   - `lookup.php?i=id` → `{id}/information`
3. Map Spoonacular's ingredient/measure fields into the modal renderer
   (`extendedIngredients[].original` is a ready-made "2 cups flour" string).

## ⚠️ Known limitations

- MealDB is a community dataset: some ingredients (e.g., cauliflower) have zero
  recipes, and names are inconsistent between singular/plural — hence the alias
  map. Ingredient amounts are free-form text ("3/4 cup", "1 tsp").
- The free tier can occasionally rate-limit; the app caches every response
  in-session to minimize calls and shows a friendly retry state if it fails.
- A meal only "counts" ingredients you own *and that the recipe lists* — it can't
  know about your salt-and-pepper "freebies", so near-misses appear in Best matches.

## 🙏 Credits

Recipe data & photos © [TheMealDB](https://www.themealdb.com/) (free public API).
Built as a self-contained vanilla-JS project — no frameworks, no dependencies.
