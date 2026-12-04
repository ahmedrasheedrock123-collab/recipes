// Calories and macros per serving.
//
// Claude estimates each ingredient line for the whole recipe (grams, kcal, protein, carbs, fat)
// and says how many servings it makes. The adding up and dividing happens here, in plain code,
// so the per-serving numbers always match the breakdown the app shows under them.
//
// A stored estimate remembers which ingredients and yield it was made from (`basis`), so the
// recipe page can say "ingredients changed" instead of showing numbers for an older version.

/** JSON schema for the nutrition part of a Claude reply (structured outputs: closed, all required). */
export const NUTRITION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['servings', 'servingNote', 'items'],
  properties: {
    servings: { type: 'integer', description: 'how many servings the whole recipe makes' },
    servingNote: { type: 'string', description: 'what one serving is, e.g. "1 of 4 bowls"; plus any big assumption' },
    items: {
      type: 'array',
      description: 'one entry per ingredient line, for the amount the whole recipe uses',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ingredient', 'grams', 'calories', 'protein', 'carbs', 'fat'],
        properties: {
          ingredient: { type: 'string' },
          grams: { type: 'number' },
          calories: { type: 'number' },
          protein: { type: 'number' },
          carbs: { type: 'number' },
          fat: { type: 'number' },
        },
      },
    },
  },
};

/** A short fingerprint of what an estimate depends on: the ingredient lines and the yield. */
export function nutritionBasis(r) {
  const text = [String(r.yieldText || '').trim().toLowerCase(), ...(r.ingredients || []).map((s) => String(s).trim().toLowerCase())].join('\n');
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const num = (v) => (Number.isFinite(+v) && +v > 0 ? +v : 0);

/** Cleans Claude's estimate and stamps it with the basis of `r` (the recipe it was made for). */
export function makeNutrition(raw, r, extra = {}) {
  if (!raw || !Array.isArray(raw.items) || !raw.items.length) return null;
  const items = raw.items
    .map((it) => ({
      ingredient: String(it.ingredient || '').trim(),
      grams: num(it.grams), calories: num(it.calories), protein: num(it.protein), carbs: num(it.carbs), fat: num(it.fat),
    }))
    .filter((it) => it.ingredient);
  if (!items.length || !items.some((it) => it.calories > 0)) return null;
  return {
    servings: Math.max(1, Math.round(num(raw.servings)) || 1),
    servingNote: String(raw.servingNote || '').trim(),
    items,
    basis: nutritionBasis(r),
    at: Date.now(),
    ...extra,
  };
}

/** Per-serving totals, rounded the way food labels round them. */
export function perServing(n) {
  if (!n?.items?.length) return null;
  const sum = (k) => n.items.reduce((t, it) => t + (it[k] || 0), 0) / n.servings;
  const kcal = sum('calories');
  const grams = (g) => (g < 10 ? Math.round(g * 2) / 2 : Math.round(g)); // ½ g steps when small
  return {
    calories: kcal < 50 ? Math.round(kcal / 5) * 5 : Math.round(kcal / 10) * 10,
    protein: grams(sum('protein')),
    carbs: grams(sum('carbs')),
    fat: grams(sum('fat')),
  };
}

/** True when the recipe's ingredients or yield changed after the estimate was made. */
export const nutritionStale = (r) => !!r.nutrition && r.nutrition.basis !== nutritionBasis(r);
