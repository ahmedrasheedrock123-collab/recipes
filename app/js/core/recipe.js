// Port of Mise/Models/Recipe.swift: the recipe record, drafts and the sample recipe.
import { formatMinutes } from './text-tools.js';

export const PARSE_SOURCES = {
  schema: { label: "Read from the page's recipe data", icon: 'doc' },
  ai: { label: 'Read on your iPhone by Apple Intelligence', icon: 'sparkles' },
  claude: { label: 'Read by Claude', icon: 'sparkles' },
  rules: { label: 'Read by simple rules – please check', icon: 'check' },
  manual: { label: 'Written by you', icon: 'pencil' },
};

/** Long, unguessable path segment so pages stay unlisted. */
export function makeSlug(random = Math.random) {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  if (globalThis.crypto?.getRandomValues && random === Math.random) {
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    for (const b of bytes) s += chars[b % chars.length]; // 256 % 32 == 0, so no bias
    return s;
  }
  for (let i = 0; i < 20; i++) s += chars[Math.floor(random() * chars.length)];
  return s;
}

export function makeId() {
  return globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/** A recipe that hasn't been saved yet: what the importer produces and the editor edits. */
export function emptyDraft() {
  return {
    title: '', summary: '', yieldText: '', cuisine: '',
    prepMinutes: 0, cookMinutes: 0,
    ingredients: [], steps: [],
    sourceURL: null, imageURL: null, imageData: null,
    imageCredit: null, // { text, url } for a found photo that needs attribution
    tags: [],
    nutrition: null, // Claude's estimate: { servings, servingNote, items[], basis, at } (core/nutrition.js)
    parsedBy: 'manual',
  };
}

export function newRecipe() {
  return {
    id: makeId(),
    ...emptyDraft(),
    isFavorite: false,
    createdAt: Date.now(),
    plannedFor: null, // "YYYY-MM-DD"
    pageSlug: makeSlug(),
    publishedURL: null,
    publishedHash: null,
    publishedImageHash: null,
  };
}

export function draftFromRecipe(r) {
  return {
    title: r.title, summary: r.summary, yieldText: r.yieldText, cuisine: r.cuisine,
    prepMinutes: r.prepMinutes, cookMinutes: r.cookMinutes,
    ingredients: [...r.ingredients], steps: [...r.steps],
    sourceURL: r.sourceURL, imageURL: r.imageURL ?? null, imageData: r.imageData,
    imageCredit: r.imageCredit ?? null, tags: [...(r.tags || [])],
    nutrition: r.nutrition ?? null,
    parsedBy: r.parsedBy,
  };
}

/** Recipe.apply(_:) — copies a reviewed draft onto a recipe. */
export function applyDraft(r, d) {
  const clean = (list) => list.map((s) => String(s).trim()).filter((s) => s);
  r.title = d.title.trim();
  r.summary = d.summary;
  r.yieldText = d.yieldText;
  r.cuisine = d.cuisine;
  r.prepMinutes = Math.max(0, d.prepMinutes | 0);
  r.cookMinutes = Math.max(0, d.cookMinutes | 0);
  r.ingredients = clean(d.ingredients);
  r.steps = clean(d.steps);
  r.sourceURL = d.sourceURL || null;
  // The editor can remove a photo, so copy all three image fields as they are.
  r.imageData = d.imageData || null;
  r.imageURL = d.imageURL || null;
  r.imageCredit = d.imageCredit || null;
  r.tags = clean(d.tags || []);
  r.nutrition = d.nutrition || null; // kept even if ingredients changed: the page shows it as out of date
  r.parsedBy = d.parsedBy;
  return r;
}

export const totalMinutes = (r) => (r.prepMinutes || 0) + (r.cookMinutes || 0);

export function metaLine(r) {
  const parts = [];
  if (r.ingredients.length) parts.push(`${r.ingredients.length} ingredients`);
  if (totalMinutes(r) > 0) parts.push(formatMinutes(totalMinutes(r)));
  return parts.join(' · ');
}

/** The research sample: handy for running the HomeView test before importing anything. */
export function sampleRecipe() {
  const r = newRecipe();
  r.title = 'Punjabi Chicken Masala Gravy';
  r.summary = 'A weeknight Punjabi chicken gravy scaled for 550 g of chicken. (Sample recipe for HomeView testing.)';
  r.yieldText = '2–3 servings';
  r.cuisine = 'Punjabi';
  r.prepMinutes = 15;
  r.cookMinutes = 45;
  r.parsedBy = 'manual';
  r.ingredients = [
    '550 g boneless, skinless chicken thighs, cut into bite-size pieces',
    '2 tbsp plain, unflavored yogurt',
    '1/4 tsp turmeric powder',
    '1 tsp Kashmiri chili powder',
    '1 tsp salt, divided',
    '3 tbsp neutral oil',
    '1 large onion, finely chopped',
    '1 tbsp ginger-garlic paste',
    '2 medium tomatoes, pureed',
    '1 1/2 tsp garam masala',
    '200 ml water',
    '2 tbsp chopped fresh coriander',
  ];
  r.steps = [
    'Mix the 550 g chicken with 2 tbsp yogurt, 1/4 tsp turmeric, 1 tsp chili powder and 1/2 tsp salt. Set aside for 15 minutes.',
    'Heat 3 tbsp oil in a heavy pan over medium heat and fry the chopped onion for 10 minutes, until deep golden.',
    'Stir in 1 tbsp ginger-garlic paste and cook for 1 minute until fragrant.',
    'Add the 2 pureed tomatoes and the remaining 1/2 tsp salt. Cook for 8 minutes, stirring, until the oil separates.',
    'Add the marinated chicken and cook on medium-high heat for 5 minutes, turning the pieces.',
    'Pour in 200 ml water, cover and simmer for 20 minutes, until the chicken is cooked through.',
    'Stir in 1 1/2 tsp garam masala and simmer uncovered for 2 minutes to thicken the gravy.',
    'Garnish with 2 tbsp coriander and serve hot with rice or roti.',
  ];
  r.tags = ['Punjabi', 'Indian', 'High Protein', 'Spicy'];
  return r;
}
