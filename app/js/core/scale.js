// Servings: cook a recipe for more or fewer people. Amounts are scaled for display (and for the
// shopping list and the HomeView page); the saved recipe keeps its own amounts.
import { parseIngredient } from './ingredient-line.js';
import { nutritionBasis, nutritionStale } from './nutrition.js';

const UNICODE = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const NUM = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\s*[¼½¾⅓⅔⅛]|\\d+\\/\\d+|\\d+(?:\\.\\d+)?|[¼½¾⅓⅔⅛])';
const METRIC = /\d\s*(?:g|kg|mg|ml|cl|l|grams?|kilograms?|kilos?|millilit(?:re|er)s?|litres?|liters?)\b/i;
const UNIT = '(?:g|kg|mg|ml|cl|l|grams?|kilograms?|kilos?|millilit(?:re|er)s?|litres?|liters?|tsp|tbsp|teaspoons?|tablespoons?|cups?|oz|ounces?|lbs?|pounds?|cloves?)';

/** "1 1/2", "1½", "3/4", "0.5", "¾" → number. */
export function parseNumber(s) {
  s = s.trim();
  let m;
  if ((m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s))) return +m[1] + m[2] / m[3];
  if ((m = /^(\d+)\s*([¼½¾⅓⅔⅛])$/.exec(s))) return +m[1] + UNICODE[m[2]];
  if ((m = /^(\d+)\/(\d+)$/.exec(s))) return m[1] / m[2];
  if (UNICODE[s] != null) return UNICODE[s];
  return parseFloat(s);
}

/** A friendly number: grams and millilitres as whole numbers, spoons and cups as ¼ ⅓ ½ ⅔ ¾. */
export function formatNumber(v, metric = false) {
  if (metric) {
    const step = v >= 1000 ? 10 : v >= 100 ? 5 : v >= 10 ? 1 : 0.1;
    const r = Math.round(v / step) * step;
    return String(+r.toFixed(1));
  }
  if (v >= 10) return String(Math.round(v));
  const whole = Math.floor(v), frac = v - whole;
  const options = [[0, ''], [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
  let best = options[0];
  for (const o of options) if (Math.abs(frac - o[0]) < Math.abs(frac - best[0])) best = o;
  const w = whole + (best[0] === 1 ? 1 : 0);
  if (!w && !best[1]) return '⅛'; // never scale an amount down to nothing
  return (w ? String(w) : '') + best[1];
}

/** "1500 g" → "1.5 kg", "0.7 kg" → "700 g" (and the same for ml and litres) after scaling. */
function tidyMetric(text) {
  return text
    .replace(/^([\d.]+)(?:–([\d.]+))?\s*(g|ml)\b/i, (m, a, b, u) => {
      if (+(b ?? a) < 1000) return m;
      const k = (v) => String(Math.round(v / 100) / 10);
      return `${k(+a)}${b ? '–' + k(+b) : ''} ${u.toLowerCase() === 'g' ? 'kg' : 'litres'}`;
    })
    .replace(/^([\d.]+)(?:–([\d.]+))?\s*(kg|kilograms?|kilos?|l|litres?|liters?)\b/i, (m, a, b, u) => {
      if (+(b ?? a) >= 1) return m;
      const g = (v) => String(Math.round((v * 1000) / 10) * 10);
      return `${g(+a)}${b ? '–' + g(+b) : ''} ${/^k/i.test(u) ? 'g' : 'ml'}`;
    });
}

/** Scales every number in a quantity like "1 1/2 tbsp" or "2–3 cloves". */
export function scaleAmount(text, factor) {
  if (factor === 1) return text;
  const metric = METRIC.test(text);
  const out = text.replace(new RegExp(NUM, 'g'), (n) => formatNumber(parseNumber(n) * factor, metric));
  return metric ? tidyMetric(out) : out;
}

/**
 * One ingredient line at a new size: the leading amount, and every other measured amount in the
 * line ("2 cans (480 g)", "1 cup / 240 ml"), but not a pack size ("2 x 400 g tins" is still 400 g
 * tins, just more of them).
 */
export function scaleIngredient(line, factor) {
  if (factor === 1) return line;
  const p = parseIngredient(line);
  if (!p.quantity) return line;
  const at = line.indexOf(p.quantity);
  const rest = line.slice(at + p.quantity.length)
    .replace(new RegExp(`(?<![\\d./])${NUM}(?:\\s*(?:-|–|to)\\s*${NUM})?\\s*${UNIT}\\b`, 'gi'), (q, offset, whole) =>
      (/[x×]\s*$/i.test(whole.slice(0, offset)) ? q : scaleAmount(q, factor)));
  return line.slice(0, at) + scaleAmount(p.quantity, factor) + rest;
}

/** Amounts written into a step ("Fry 1 onion in 2 tbsp oil"): only numbers with a unit, never times. */
export function scaleStep(step, factor) {
  if (factor === 1) return step;
  return step.replace(new RegExp(`(${NUM})(\\s*(?:-|–|to)\\s*${NUM})?(\\s*${UNIT}\\b)`, 'gi'),
    (m, a, range = '', unit) => scaleAmount(a + range + unit, factor));
}

/** The servings a recipe is written for: the number in "4 servings" / "Serves 4–6", else null. */
export function baseServings(yieldText) {
  const nums = String(yieldText || '').match(/\d+/g);
  if (!nums) return null;
  const n = nums.slice(0, 2).map(Number);
  return Math.max(1, Math.round(n.length === 2 ? (n[0] + n[1]) / 2 : n[0]));
}

/** A copy of the recipe for `servings` people (for the shopping list and the HomeView page). */
export function scaledRecipe(r, servings) {
  const base = baseServings(r.yieldText);
  if (!base || !servings || servings === base) return r;
  const f = servings / base;
  const copy = {
    ...r,
    yieldText: String(r.yieldText).replace(/\d+(?:\s*[-–]\s*\d+)?/, String(servings)),
    ingredients: r.ingredients.map((l) => scaleIngredient(l, f)),
    steps: r.steps.map((s) => scaleStep(s, f)),
  };
  // Per serving, nothing changes: keep a current estimate current for the scaled copy.
  if (r.nutrition && !nutritionStale(r)) copy.nutrition = { ...r.nutrition, basis: nutritionBasis(copy) };
  return copy;
}
