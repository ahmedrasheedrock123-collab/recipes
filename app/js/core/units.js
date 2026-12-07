// UK metric everywhere: grams and kilograms, millilitres and litres, °C and centimetres.
// Teaspoons, tablespoons and cups stay (they're how people measure at home).
//
// Recipes from American sites often give two systems in one line ("1 cup / 240 ml red wine",
// "1.5 pounds (1 kg) beef", "350°F (180°C)"). Only one of the pair would change with the servings,
// so the line ends up contradicting itself. Here a pair keeps one measure (the spoon if there is
// one, else the metric one), and anything left in pounds, ounces, fluid ounces, pints, sticks of
// butter, °F or inches is converted.

const FRAC = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const NUM = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\s*[¼½¾⅓⅔⅛]|\\d+\\/\\d+|\\d+(?:\\.\\d+)?|[¼½¾⅓⅔⅛])';
const RANGE = `${NUM}(?:\\s*(?:-|–|to)\\s*${NUM})?`;

function num(s) {
  s = String(s).trim();
  let m;
  if ((m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s))) return +m[1] + m[2] / m[3];
  if ((m = /^(\d+)\s*([¼½¾⅓⅔⅛])$/.exec(s))) return +m[1] + FRAC[m[2]];
  if ((m = /^(\d+)\/(\d+)$/.exec(s))) return m[1] / m[2];
  if (FRAC[s] != null) return FRAC[s];
  return parseFloat(s);
}

// Unit words, longest first so "fl oz" wins over "oz". Each: [pattern, kind].
const UNITS = [
  ['fl\\.?\\s?oz\\.?|fluid\\s+ounces?', 'floz'],
  ['(?:US\\s+)?pints?|pt\\.?', 'pint'],
  ['quarts?|qt\\.?', 'quart'],
  ['gallons?|gal\\.?', 'gallon'],
  ['pounds?|lbs?\\.?', 'lb'],
  ['ounces?|oz\\.?', 'oz'],
  ['sticks?', 'stick'],
  ['kilograms?|kilos?|kgs?', 'kg'],
  ['grams?|grammes?|gr|g', 'g'],
  ['milligrams?|mg', 'mg'],
  ['millilit(?:re|er)s?|mls?', 'ml'],
  ['centilit(?:re|er)s?|cl', 'cl'],
  ['lit(?:re|er)s?|l', 'l'],
  ['tablespoons?|tbsps?\\.?|tbs\\.?|T(?=\\s)', 'tbsp'],
  ['teaspoons?|tsps?\\.?|t(?=\\s)', 'tsp'],
  ['cups?', 'cup'],
  ['°\\s?C|degrees\\s+C(?:elsius)?|ºC', 'C'],
  ['°\\s?F|degrees\\s+F(?:ahrenheit)?|ºF|F(?=\\b)', 'F'],
];
const UNIT_RE = UNITS.map(([p]) => `(?:${p})`).join('|');
const kindOf = (u) => UNITS.find(([p]) => new RegExp(`^(?:${p})$`, 'i').test(u.trim()))?.[1] || null;

const METRIC = new Set(['g', 'kg', 'mg', 'ml', 'cl', 'l', 'C']);
const SPOON = new Set(['tsp', 'tbsp']);
/** "2 lb" and similar, as one measure: amount (maybe a range) + unit. */
const MEASURE = `(${RANGE})\\s*-?\\s*(${UNIT_RE})(?![a-z])`;

/** A tidy metric amount: whole grams under a kilo, then kilos to one decimal. */
function metricText(value, base /* 'g' | 'ml' */) {
  if (value >= 1000) {
    const big = Math.round(value / 100) / 10;
    return `${big} ${base === 'g' ? 'kg' : 'litres'}`.replace(/^1 litres/, '1 litre');
  }
  const step = value >= 250 ? 10 : value >= 50 ? 5 : 1;
  return `${Math.max(1, Math.round(value / step) * step)} ${base}`;
}

/** A range in one base unit ("900 g–1.4 kg" reads badly, so both ends share the larger unit). */
function metricRange(lo, hi, base) {
  if (hi == null) return metricText(lo, base);
  if (hi >= 1000) {
    const k = (v) => Math.round(v / 100) / 10;
    return `${k(lo)}–${k(hi)} ${base === 'g' ? 'kg' : 'litres'}`;
  }
  const a = metricText(lo, base).split(' ')[0], b = metricText(hi, base);
  return `${a}–${b}`;
}

const TO_METRIC = {
  lb: [453.6, 'g'], oz: [28.35, 'g'], floz: [29.57, 'ml'], quart: [946, 'ml'], gallon: [3785, 'ml'],
};

function convert(amount, unit, { usPints = true, butter = false } = {}) {
  const kind = kindOf(unit);
  const [a, b] = amount.split(/\s*(?:-|–|to)\s*/).map(num);
  const both = (f, base) => metricRange(a * f, b != null ? b * f : null, base);
  if (TO_METRIC[kind]) return both(...TO_METRIC[kind]);
  if (kind === 'pint') return both(/US/i.test(unit) || usPints ? 473 : 568, 'ml');
  if (kind === 'stick' && butter) return both(113, 'g');
  if (kind === 'F') {
    const c = (f) => Math.round(((f - 32) * 5) / 9 / 10) * 10;
    return b != null ? `${c(a)}–${c(b)}°C` : `${c(a)}°C`;
  }
  return null;
}

/** "1 cup / 240 ml", "1.5 pounds (1 kg)", "180°C (350°F)" → one measure. */
function collapsePairs(line, onPair = () => {}) {
  const pair = new RegExp(`${MEASURE}(\\s*(?:\\/|\\bor\\b|\\|)\\s*|\\s*\\(\\s*(?:about\\s+|approx\\.?\\s+|approximately\\s+)?)${MEASURE}(\\s*\\))?`, 'gi');
  return line.replace(pair, (all, a1, u1, sep, a2, u2, close, offset) => {
    // A bracket opened must be closed for this to be a pair ("2 cups (240 ml) milk").
    if (sep.includes('(') && !close) return all;
    const k1 = kindOf(u1), k2 = kindOf(u2);
    if (!k1 || !k2) return all;
    const first = `${a1} ${u1}`.replace(/\s+(°)/, '$1'), second = `${a2} ${u2}`.replace(/\s+(°)/, '$1');
    const keepSecond = !SPOON.has(k1) && (SPOON.has(k2) || (METRIC.has(k2) && !METRIC.has(k1)));
    onPair(keepSecond ? first : second, keepSecond ? second : first, line.slice(offset + all.length));
    return keepSecond ? second : first;
  });
}

/** Canonical short metric unit words: "2 kilograms" → "2 kg", "500 millilitres" → "500 ml". */
function shortUnits(line) {
  return line
    .replace(new RegExp(`(${RANGE})\\s*(?:kilograms?|kilos?|kgs)\\b`, 'gi'), '$1 kg')
    .replace(new RegExp(`(${RANGE})\\s*(?:grams?|grammes?)\\b`, 'gi'), '$1 g')
    .replace(new RegExp(`(${RANGE})\\s*(?:millilit(?:re|er)s?|mls)\\b`, 'gi'), '$1 ml')
    .replace(/\blit(?:er)(s?)\b/gi, 'litre$1');
}

/**
 * One ingredient line or step in UK metric. `usPints`: the recipe is American (it uses cups),
 * so a pint is 473 ml rather than 568 ml.
 */
export function ukMetric(text, { usPints = true, onPair } = {}) {
  let s = String(text ?? '');
  if (!s.trim()) return s;
  // "1 lb 4 oz" is one weight.
  s = s.replace(/(\d+(?:\.\d+)?)\s*(?:pounds?|lbs?\.?)\s*(?:,|and)?\s*(\d+(?:\.\d+)?)\s*(?:ounces?|oz\.?)(?![a-z])/gi,
    (all, lb, oz) => metricText(lb * 453.6 + oz * 28.35, 'g'));
  s = collapsePairs(s, onPair);
  const butter = /\bbutter\b/i.test(s);
  // Anything still imperial.
  s = s.replace(new RegExp(MEASURE, 'gi'), (all, amount, unit) => {
    const kind = kindOf(unit);
    if (!kind || METRIC.has(kind) || SPOON.has(kind) || kind === 'cup') return all;
    // A bare "F" or "T" only counts straight after a number ("350F"), never "2 Fish".
    if ((kind === 'F' && /^F$/i.test(unit.trim()) && !/^\d{3}\s*F$/i.test(all.trim()))) return all;
    return convert(amount, unit, { usPints, butter }) ?? all;
  });
  // Inches: "9x13-inch pan", "1-inch pieces", "½ inch thick".
  s = s.replace(new RegExp(`(${NUM})\\s*[x×]\\s*(${NUM})\\s*-?\\s*(?:inch(?:es)?|in\\.|″|")(?![a-z])`, 'gi'),
    (all, a, b) => `${cm(num(a))} x ${cm(num(b))} cm`);
  s = s.replace(new RegExp(`(${RANGE})\\s*-?\\s*(?:inch(?:es)?|″)(?![a-z])`, 'gi'), (all, amount) => {
    const [a, b] = amount.split(/\s*(?:-|–|to)\s*/).map(num);
    return b != null ? `${cm(a)}–${cm(b)} cm` : `${cm(a)} cm`;
  });
  return shortUnits(s).replace(/(\d)\s+°C/g, '$1°C');
}

const cm = (inches) => { const v = inches * 2.54; return v < 5 ? String(Math.round(v * 2) / 2) : String(Math.round(v)); };

// Words that don't identify an ingredient ("1 cup of chopped fresh basil" → "basil").
const SKIP = new Set(['the', 'and', 'fresh', 'freshly', 'chopped', 'finely', 'roughly', 'large', 'medium', 'small', 'about', 'cubed', 'diced', 'sliced', 'minced', 'ground', 'dry', 'dried', 'boneless', 'skinless', 'packed', 'cold', 'warm', 'hot', 'whole', 'can', 'cans', 'tin', 'tins']);

/** True when a recipe is written in US measures, so its pints are US pints. */
export const isAmerican = (lines) => /\b(cups?|pounds?|lbs?|ounces?|oz|sticks?)\b|°\s?F\b/i.test(lines.join('\n'));

/** Every ingredient and step of a recipe (or draft) in UK metric. Returns true if anything changed. */
export function metricRecipe(r) {
  const lines = [...(r.ingredients || []), ...(r.steps || [])];
  const opts = { usPints: isAmerican(lines) };
  const before = lines.join('\n');
  // An ingredient that gave two measures keeps one; a step that names the other one for the same
  // ingredient ("Add the 1 cup red wine" with "240 ml red wine") is changed to match.
  const swaps = [];
  r.ingredients = (r.ingredients || []).map((l) => ukMetric(l, { ...opts, onPair: (dropped, kept, rest) => {
    const word = (rest.toLowerCase().match(/[a-z]{3,}/g) || []).find((w) => !SKIP.has(w));
    if (word) swaps.push({ dropped, kept, word });
  } }));
  r.steps = (r.steps || []).map((l) => {
    for (const { dropped, kept, word } of swaps) {
      const esc = dropped.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
      l = l.replace(new RegExp(`(?<![\\d./])${esc}(?![a-z])(?=(?:\\s+(?:of\\s+)?(?:the\\s+)?[\\w-]+){0,3}?\\s+${word})`, 'gi'), kept);
    }
    return ukMetric(l, opts);
  });
  return [...r.ingredients, ...r.steps].join('\n') !== before;
}
