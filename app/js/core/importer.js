// The web version of Mise/Import/RecipeImporter.swift.
// The web app can't fetch other sites (CORS), so recipes arrive as:
//   1. pasted text                        → simple rules (HeuristicParser) → quantities into steps
//   2. a payload from the "Send to Simmer" Shortcut, in the URL (#import=…) or pasted:
//        a. a schema.org Recipe (JSON-LD), as the page published it   → quantities into steps
//        b. structured fields from Apple Intelligence ("Use Model")   → taken as-is
//        c. { text, url }: the page's text when it had no recipe data → simple rules
import { findRecipe, draftFromJSONLD, recipeFromHTML } from './jsonld.js';
import { heuristicParse } from './heuristic-parser.js';
import { inlineQuantities } from './step-enricher.js';
import { emptyDraft } from './recipe.js';
import { splitForHomeView } from './steps.js';
import { metricRecipe } from './units.js';
import { smartTags, mergeTags } from './tags.js';
import { makeNutrition } from './nutrition.js';
import { htmlToText, minutesIn, minutesISO, stripTags, splitLines, trimWS } from './text-tools.js';

/** Turns the text after "#import=" (or a pasted payload) into a JS value. Throws if it isn't one. */
export function decodePayload(raw) {
  let s = String(raw).trim();
  if (/^simmer-ai\b/i.test(s)) return parseAIWrapper(s);
  // A whole Simmer URL was pasted: keep the part after #import=
  const at = s.indexOf('#import=');
  if (at >= 0) s = s.slice(at + '#import='.length);
  else if (s.startsWith('import=')) s = s.slice('import='.length);

  const tryJSON = (t) => { try { return JSON.parse(t); } catch { return undefined; } };
  // Raw JSON (pasted)
  let v = tryJSON(s);
  if (v !== undefined && typeof v === 'object') return v;
  // URL-encoded JSON (Shortcuts' "URL Encode" action)
  let decoded = s;
  try { decoded = decodeURIComponent(s.replace(/\+/g, '%20')); } catch { /* not encoded */ }
  v = tryJSON(decoded);
  if (v !== undefined && typeof v === 'object') return v;
  // base64url or standard base64 (Shortcuts' "Base64 Encode"), possibly with line breaks
  const b64 = decoded.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (/^[A-Za-z0-9+/]+=*$/.test(b64)) {
    try {
      const padded = b64 + '==='.slice((b64.length + 3) % 4);
      const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
      v = tryJSON(new TextDecoder().decode(bytes));
      if (v !== undefined && typeof v === 'object') return v;
    } catch { /* fall through */ }
  }
  if (/^simmer-ai\b/i.test(decoded.trim())) return parseAIWrapper(decoded.trim());
  throw new Error("That doesn't look like a recipe from the Send to Simmer shortcut.");
}

/** The first {...} in a model reply, even inside ```json fences or after a sentence. */
export function extractJSONObject(text) {
  const t = String(text);
  const start = t.indexOf('{'), end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(t.slice(start, end + 1)); } catch { return null; }
}

/**
 * The shortcut's Apple Intelligence branch sends plain text, so nothing needs escaping:
 *   simmer-ai
 *   {page JSON from the Run JavaScript step: url, title, image, text}
 *   ---
 *   {the model's JSON reply}
 */
function parseAIWrapper(s) {
  const body = s.replace(/^simmer-ai[^\n]*\n?/i, '');
  const [pagePart, ...rest] = body.split(/\n-{3,}\s*\n/);
  const page = extractJSONObject(pagePart) || {};
  const model = extractJSONObject(rest.join('\n---\n'));
  if (model && (model.ingredients || model.steps)) {
    return { ...model, source: 'ai', url: model.url || page.url, image: model.image || page.image };
  }
  // The model's reply wasn't usable: fall back to simple rules on the page text.
  return { url: page.url, title: page.title, image: page.image, text: page.text || rest.join('\n') };
}

export function encodePayload(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Does this pasted text look like a Shortcut payload rather than a recipe written out? */
export function looksLikePayload(text) {
  const t = String(text).trim();
  return t.includes('#import=') || t.startsWith('import=') || /^simmer-ai\b/i.test(t) || ((t.startsWith('{') || t.startsWith('[')) && t.endsWith(t.startsWith('{') ? '}' : ']'));
}

/** A pasted link (alone, or in a short share-sheet style snippet). */
export function linkIn(text) {
  const t = String(text).trim();
  if (t.length >= 400) return null;
  const m = /\bhttps?:\/\/[^\s<>"']+/i.exec(t);
  return m ? m[0] : null;
}

const asList = (v) => {
  if (Array.isArray(v)) return v.flatMap((x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? [x.text ?? x.name ?? ''] : [String(x)]));
  if (typeof v === 'string') return splitLines(v);
  return [];
};
const cleanList = (v) => asList(v).map((s) => trimWS(stripTags(String(s)))).map((s) => s.replace(/^\s*(?:[•\-\*–·]|\d+[.)])\s+/, '')).filter((s) => s);
const asMinutes = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.round(v));
  if (typeof v === 'string' && v.trim()) return /^\s*\d+\s*$/.test(v) ? parseInt(v, 10) : minutesISO(v.trim()) || minutesIn(v);
  return 0;
};

/**
 * Payload (any of the shapes above) → { draft, enrich } where `enrich` says whether the
 * quantities-into-steps pass should run (not for AI output, which already did it).
 */
export function draftFromPayload(p) {
  if (Array.isArray(p) || (p && (p['@type'] || p['@graph'] || p.mainEntity))) {
    const obj = findRecipe(p);
    if (!obj) throw new Error('The page data had no Recipe in it.');
    return { draft: draftFromJSONLD(obj, typeof obj.url === 'string' ? obj.url : null), enrich: true };
  }
  if (!p || typeof p !== 'object') throw new Error('Nothing to import.');
  const url = typeof p.url === 'string' && p.url ? p.url : null;

  // { jsonld: <object or JSON string>, url }
  if (p.jsonld) {
    let ld = p.jsonld;
    if (typeof ld === 'string') { try { ld = JSON.parse(ld); } catch { ld = null; } }
    const obj = ld && findRecipe(ld);
    if (obj) return { draft: draftFromJSONLD(obj, url ?? (typeof obj.url === 'string' ? obj.url : null)), enrich: true };
  }
  // { html, url }
  if (typeof p.html === 'string' && p.html) {
    const fromLD = recipeFromHTML(p.html, url);
    if (fromLD) return { draft: fromLD, enrich: true };
    const d = heuristicParse(htmlToText(p.html));
    d.sourceURL = url;
    return { draft: d, enrich: true };
  }
  // Structured fields (Apple Intelligence via the Shortcut's "Use Model", or typed by hand)
  const ingredients = cleanList(p.ingredients ?? p.recipeIngredient);
  const steps = cleanList(p.steps ?? p.instructions ?? p.recipeInstructions);
  if (ingredients.length || steps.length) {
    const d = emptyDraft();
    d.title = trimWS(String(p.title ?? p.name ?? '')).replace(/\s*recipe\s*$/i, '');
    d.summary = String(p.summary ?? p.description ?? '').trim();
    d.yieldText = String(p.yieldText ?? p.yield ?? p.servings ?? p.recipeYield ?? '').trim();
    d.cuisine = String(p.cuisine ?? p.recipeCuisine ?? '').trim();
    d.prepMinutes = asMinutes(p.prepMinutes ?? p.prepTime);
    d.cookMinutes = asMinutes(p.cookMinutes ?? p.cookTime);
    d.ingredients = ingredients;
    d.steps = steps;
    d.sourceURL = url;
    if (typeof p.image === 'string' && /^https?:/i.test(p.image)) d.imageURL = p.image;
    d.tags = asList(p.tags ?? p.keywords).flatMap((t) => String(t).split(','));
    const source = String(p.source ?? p.parsedBy ?? 'ai');
    d.parsedBy = ['ai', 'claude', 'schema', 'rules', 'manual'].includes(source) ? source : 'ai';
    // Claude's estimate rides along; stamped with these (cleaned) ingredient lines.
    if (Array.isArray(p.nutrition?.items)) d.nutrition = makeNutrition(p.nutrition, d, { by: p.nutrition.by || d.parsedBy });
    // Apple Intelligence and Claude already put quantities into the steps.
    return { draft: d, enrich: !['ai', 'claude'].includes(d.parsedBy) };
  }
  // { text, url }
  if (typeof p.text === 'string' && p.text.trim()) {
    const d = heuristicParse(p.text);
    d.sourceURL = url;
    if (!d.title && typeof p.title === 'string') d.title = p.title;
    if (typeof p.image === 'string' && /^https?:/i.test(p.image)) d.imageURL = p.image;
    return { draft: d, enrich: true };
  }
  throw new Error("The shortcut sent a page, but there was no recipe in it.");
}

/**
 * Every import ends here: quantities into the steps (unless Apple Intelligence already did it),
 * steps sized for HomeView's one-step-per-swipe view, then smart tags. Amounts are in UK metric
 * first, so the quantities copied into steps are too.
 */
export function finishDraft(d, { enrich = true, quantitiesInSteps = true, splitSteps = false } = {}) {
  // An http:// photo is blocked inside an https app and page; the https:// address nearly always works.
  if (typeof d.imageURL === 'string') d.imageURL = d.imageURL.replace(/^http:\/\//i, 'https://');
  metricRecipe(d);
  if (enrich && quantitiesInSteps) d.steps = inlineQuantities(d.steps, d.ingredients);
  if (splitSteps) d.steps = splitForHomeView(d.steps);
  d.tags = mergeTags(d.tags || [], smartTags(d)).slice(0, 6);
  return d;
}

/** Pasted text → draft, the in-app path (no AI inside a web page). */
export function importText(text, options = {}) {
  return finishDraft(heuristicParse(text), options);
}

export function importPayload(raw, options = {}) {
  const payload = typeof raw === 'string' ? decodePayload(raw) : raw;
  const { draft, enrich } = draftFromPayload(payload);
  return finishDraft(draft, { ...options, enrich });
}
