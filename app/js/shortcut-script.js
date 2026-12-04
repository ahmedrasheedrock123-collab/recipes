// Text the "Send to Simmer" shortcut needs. Settings has Copy buttons for both,
// so nobody has to type JavaScript on an iPhone. See SHORTCUT.md for the build steps.

/** For the Shortcuts action "Run JavaScript on Web Page". Returns JSON text. */
export const SHORTCUT_JS = `// Send to Simmer: read the recipe on this page.
var out = { url: location.href };
var KEEP = ["@context","@type","name","description","recipeIngredient","ingredients","recipeInstructions","recipeYield","recipeCuisine","prepTime","cookTime","totalTime","image","url"];
function find(n) {
  if (!n || typeof n !== "object") return null;
  if (Array.isArray(n)) { for (var i = 0; i < n.length; i++) { var r = find(n[i]); if (r) return r; } return null; }
  var t = n["@type"];
  if (t === "Recipe" || (Array.isArray(t) && t.indexOf("Recipe") >= 0)) return n;
  return find(n["@graph"]) || find(n.mainEntity);
}
var found = null;
document.querySelectorAll('script[type="application/ld+json"]').forEach(function (s) {
  if (found) return;
  try { found = find(JSON.parse(s.textContent)); } catch (e) {}
});
if (found) {
  var slim = {};
  KEEP.forEach(function (k) { if (found[k] !== undefined) slim[k] = found[k]; });
  slim.url = location.href;
  out.jsonld = slim;
} else {
  var box = document.querySelector('[itemtype*="Recipe"], .wprm-recipe, .tasty-recipes, .recipe, article, main') || document.body;
  var text = box.innerText || document.body.innerText;
  var at = text.search(/ingredients/i);
  if (at > 2000) text = text.slice(at - 300);
  out.title = document.title;
  out.text = text.slice(0, 6000);
  var og = document.querySelector('meta[property="og:image"], meta[name="twitter:image"]');
  if (og && og.content) out.image = og.content;
  else {
    var big = Array.prototype.find.call(box.querySelectorAll("img"), function (im) { return im.naturalWidth >= 500 && /^https?:/.test(im.currentSrc || im.src); });
    if (big) out.image = big.currentSrc || big.src;
  }
}
completion(JSON.stringify(out));`;

/** For the Shortcuts action "Use Model" (On-Device), when the page has no recipe data. */
export const SHORTCUT_PROMPT = `You turn messy recipe text into a clean cook-along recipe for a kitchen display. Copy ingredient wording and amounts faithfully. Never invent ingredients, quantities or steps. Ignore ads, life stories, comments and navigation text.

Reply with JSON only, no other words, with exactly these keys:
"title": short recipe title, without the word Recipe
"summary": one sentence describing the dish, or ""
"yieldText": yield as written, e.g. "4 servings", or ""
"cuisine": e.g. "Italian", or ""
"prepMinutes": number, 0 if unknown
"cookMinutes": number, 0 if unknown
"ingredients": list of strings, every ingredient exactly as written, with quantity and unit
"steps": list of strings in order. The cook sees one step per screen and swipes to the next, so size each step for that: group small related actions that happen together into one step (e.g. "Wait 5 minutes, then stir in the 200 g peas"), but never put the whole method in one step; a step is usually 1 to 3 sentences. The first time a step uses an ingredient, name its exact quantity (e.g. "Chop 2 onions and add 2 tsp turmeric"). Keep every time such as "20 minutes" written in the step.
"tags": list of up to 5 short tags: cuisine (e.g. "Indian", "Mexican"), kind of dish (e.g. "Dessert", "Breakfast", "Soup"), and diet only if true (e.g. "Vegetarian", "High Protein").

The page:`;
