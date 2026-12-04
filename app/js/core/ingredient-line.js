// Port of Mise/Import/IngredientLine.swift.
// Splits "1 1/2 tsp garam masala" into quantity "1 1/2 tsp", name "garam masala"
// and match keywords ["garam", "masala"].
import { firstMatch, replace, trimWS, charCount } from './text-tools.js';

const QUANTITY_PATTERN =
  '^\\s*((?:\\d+\\s+)?\\d+(?:[./]\\d+)?|[¼½¾⅓⅔⅛]|\\d+\\s*[¼½¾⅓⅔⅛])(?:\\s*(?:-|–|to)\\s*\\d+(?:[./]\\d+)?)?\\s*(?:(?:g|kg|mg|ml|l|litres?|liters?|tsp|teaspoons?|tbsp|tablespoons?|cups?|oz|ounces?|lbs?|pounds?|cloves?|pinch(?:es)?|handfuls?|cans?|tins?|slices?|sprigs?|bunch(?:es)?|sticks?|pieces?)\\b\\.?)?';

/** Words that describe an ingredient but don't identify it. */
const DESCRIPTORS = new Set([
  'fresh', 'freshly', 'chopped', 'finely', 'roughly', 'thinly', 'large', 'medium', 'small', 'boneless',
  'skinless', 'cut', 'into', 'bite', 'size', 'pieces', 'piece', 'plain', 'unflavored', 'unflavoured',
  'divided', 'pureed', 'puréed', 'minced', 'diced', 'sliced', 'grated', 'ground', 'powder', 'and', 'the',
  'for', 'with', 'about', 'optional', 'taste', 'plus', 'more', 'extra', 'neutral', 'whole', 'ripe',
  'peeled', 'softened', 'melted', 'room', 'temperature', 'cold', 'warm', 'hot', 'packed', 'heaped',
  'level', 'serve', 'serving', 'garnish', 'halved', 'quartered', 'crushed', 'beaten', 'dried', 'paste',
]);

/** CharacterSet.letters.inverted: anything that isn't a letter or combining mark. */
export const NON_LETTERS = /[^\p{L}\p{M}]+/u;

export function parseIngredient(raw) {
  let quantity, name;
  const m = firstMatch(QUANTITY_PATTERN, raw);
  if (m && m[1] !== '') {
    quantity = trimWS(m[0]);
    name = trimWS(raw.slice(m[0].length)).replace(/^of\s+/, '');
  } else {
    quantity = '';
    name = trimWS(raw);
  }
  const base = replace('\\([^)]*\\)', name.toLowerCase(), ' ');
  const keywords = [];
  for (const w of base.split(NON_LETTERS)) {
    if (charCount(w) < 3 || DESCRIPTORS.has(w)) continue;
    keywords.push(w);
    if (['oes', 'ches', 'shes', 'xes'].some((s) => w.endsWith(s))) keywords.push(w.slice(0, -2));
    else if (w.endsWith('s') && !w.endsWith('ss') && charCount(w) > 3) keywords.push(w.slice(0, -1));
  }
  return { raw, quantity, name, keywords };
}
