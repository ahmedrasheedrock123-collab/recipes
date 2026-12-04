// Port of Mise/Import/JSONLDExtractor.swift: reads schema.org Recipe JSON-LD,
// the same data HomeView's Safari looks for.
import { regex, replace, stripTags, splitLines, trimWS, minutesISO } from './text-tools.js';
import { emptyDraft } from './recipe.js';

export function recipeFromHTML(html, pageURL) {
  const re = regex('<script[^>]*type\\s*=\\s*["\']?application/ld\\+json["\']?[^>]*>(.*?)</script>', 'g');
  for (const m of html.matchAll(re)) {
    let json;
    try { json = JSON.parse(m[1].trim()); } catch { continue; }
    const obj = findRecipe(json);
    if (obj) return draftFromJSONLD(obj, pageURL);
  }
  return null;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function findRecipe(node) {
  if (Array.isArray(node)) {
    for (const n of node) { const r = findRecipe(n); if (r) return r; }
    return null;
  }
  if (!isObject(node)) return null;
  const type = node['@type'];
  if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) return node;
  if ('@graph' in node) return findRecipe(node['@graph']);
  if ('mainEntity' in node) return findRecipe(node.mainEntity);
  return null;
}

export function draftFromJSONLD(o, pageURL) {
  const d = emptyDraft();
  d.parsedBy = 'schema';
  d.sourceURL = pageURL ? String(pageURL) : null;
  d.title = clean(o.name);
  d.summary = clean(o.description);
  d.cuisine = strings(o.recipeCuisine)[0] ?? '';
  d.yieldText = yieldText(o.recipeYield);
  d.ingredients = strings(o.recipeIngredient ?? o.ingredients).filter((s) => s);
  d.steps = instructions(o.recipeInstructions);
  d.tags = strings(o.recipeCategory).flatMap((t) => t.split(',')).map((t) => t.trim()).filter((t) => t && t.length <= 24);
  const iso = (v) => (typeof v === 'string' ? minutesISO(v) : 0);
  const prep = iso(o.prepTime), cook = iso(o.cookTime), total = iso(o.totalTime);
  d.prepMinutes = prep;
  d.cookMinutes = cook > 0 ? cook : Math.max(0, total - prep);
  const img = imageURL(o.image);
  if (img) {
    try { d.imageURL = new URL(img, pageURL || undefined).href; } catch { /* relative without a base */ }
  }
  return d;
}

function clean(v) {
  return typeof v === 'string' ? stripTags(v) : '';
}

function strings(v) {
  if (typeof v === 'string') return [stripTags(v)];
  if (Array.isArray(v)) return v.filter((x) => typeof x === 'string').map(stripTags);
  return [];
}

function yieldText(v) {
  if (typeof v === 'number') return `${v} servings`;
  const all = [...strings(v), ...(Array.isArray(v) ? v.filter((x) => typeof x === 'number').map(String) : [])];
  // Prefer the most descriptive form, e.g. "2–3 servings" over "3".
  return all.find((s) => /\p{L}/u.test(s)) ?? all[0] ?? '';
}

function imageURL(v) {
  if (typeof v === 'string') return v;
  if (isObject(v)) return (typeof v.url === 'string' ? v.url : null) ?? (typeof v.contentUrl === 'string' ? v.contentUrl : null);
  if (Array.isArray(v)) {
    for (const x of v) { const u = imageURL(x); if (u) return u; }
  }
  return null;
}

/** Flattens string | [string] | [HowToStep] | [HowToSection] into ordered step text. */
function instructions(v) {
  if (typeof v === 'string') {
    // One blob: split on newlines or numbered sentences.
    const text = stripTags(replace('<br\\s*/?>|</p>|</li>', v, '\n'));
    return splitLines(text).map((l) => trimWS(replace('^\\s*\\d+[.)]\\s*', l, ''))).filter((l) => l);
  }
  if (Array.isArray(v)) return v.flatMap(instructions);
  if (isObject(v)) {
    if ('itemListElement' in v) return instructions(v.itemListElement);
    const text = clean(v.text);
    return text ? [text] : strings(v.name);
  }
  return [];
}
