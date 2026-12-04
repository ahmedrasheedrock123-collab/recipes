// Smart tags, worked out from the recipe itself: cuisine, kind of dish, diet, protein, speed.
// Apple Intelligence (via the shortcut) may suggest tags too; they're merged with these.
import { parseIngredient } from './ingredient-line.js';
import { totalMinutes } from './recipe.js';

const has = (text, words) => words.some((w) => new RegExp(`(?<![\\p{L}])${w}`, 'iu').test(text));

const CUISINES = [
  ['Mexican', ['taco', 'tortilla', 'enchilada', 'burrito', 'quesadilla', 'salsa', 'jalape', 'chipotle', 'guacamole', 'fajita', 'mole\\b', 'pozole', 'tamale']],
  ['Italian', ['pasta', 'spaghetti', 'risotto', 'pesto', 'lasagn', 'gnocchi', 'parmigiana', 'carbonara', 'focaccia', 'bolognese', 'tiramisu', 'penne', 'linguine', 'italian']],
  ['Middle Eastern', ['shakshuka', 'shakshouka', 'tahini', "za'atar", 'zaatar', 'sumac', 'hummus', 'falafel', 'shawarma', 'tabbouleh', 'freekeh', 'labneh']],
  ['Japanese', ['miso', 'udon', 'ramen', 'teriyaki', 'sushi', 'mirin', 'katsu', 'tempura', 'soba', 'dashi', 'japanese']],
  ['Chinese', ['stir-fry', 'stir fry', 'wok', 'hoisin', 'bok choy', 'szechuan', 'sichuan', 'dumpling', 'chow mein', 'kung pao', 'chinese']],
  ['Thai', ['thai', 'lemongrass', 'fish sauce', 'pad thai', 'galangal', 'green curry paste', 'red curry paste']],
  ['Korean', ['kimchi', 'gochujang', 'bibimbap', 'bulgogi', 'korean']],
  ['French', ['gratin', 'ratatouille', 'bourguignon', 'coq au vin', 'quiche', 'crêpe', 'crepe', 'béchamel', 'bechamel', 'french']],
  ['Indian', ['masala', 'curry', 'tikka', 'dal\\b', 'daal', 'dhal', 'paneer', 'biryani', 'tandoori', 'korma', 'vindaloo', 'chana', 'aloo', 'saag', 'roti', 'naan', 'punjabi', 'gujarati', 'kerala', 'goan', 'mughlai', 'bengali']],
];
/** Regional names that should also carry the broad cuisine tag. */
const REGIONS = { punjabi: 'Indian', gujarati: 'Indian', bengali: 'Indian', kerala: 'Indian', goan: 'Indian', mughlai: 'Indian', 'south indian': 'Indian', sicilian: 'Italian', tuscan: 'Italian', 'tex-mex': 'Mexican', lebanese: 'Middle Eastern', persian: 'Middle Eastern', israeli: 'Middle Eastern', turkish: 'Middle Eastern', cantonese: 'Chinese' };

const MEAT = ['chicken', 'beef', 'pork', 'lamb', 'mutton', 'goat', 'bacon', 'ham\\b', 'sausage', 'chorizo', 'turkey', 'duck', 'mince', 'steak', 'veal', 'prosciutto', 'pancetta', 'salami', 'anchov', 'gelatin'];
const FISH = ['fish', 'salmon', 'tuna', 'cod\\b', 'prawn', 'shrimp', 'crab', 'lobster', 'mussel', 'clam', 'squid', 'haddock', 'mackerel', 'sardine', 'fish sauce'];
const ANIMAL = ['egg', 'milk', 'butter', 'cream', 'cheese', 'yogurt', 'yoghurt', 'ghee', 'honey', 'paneer', 'parmesan', 'mozzarella', 'feta', 'mayonnaise', 'labneh', 'creme fraiche', 'crème fraîche'];
const DESSERT = ['cake', 'cookie', 'brownie', 'dessert', 'pudding', 'tart\\b', 'muffin', 'ice cream', 'cheesecake', 'crumble', 'mousse', 'tiramisu', 'pavlova', 'fudge', 'blondie', 'cupcake', 'kheer', 'halwa', 'gulab'];
const BREAKFAST = ['pancake', 'porridge', 'oatmeal', 'overnight oats', 'granola', 'omelette', 'omelet', 'breakfast', 'waffle', 'french toast', 'frittata', 'shakshuka', 'scrambled'];

/** Grams of protein per gram of ingredient (raw), and per piece for eggs. */
const PROTEIN = [
  [['chicken', 'turkey'], 0.24], [['beef', 'steak', 'mince', 'lamb', 'mutton', 'goat', 'pork', 'veal'], 0.25],
  [['salmon', 'tuna', 'cod', 'fish', 'haddock', 'mackerel', 'prawn', 'shrimp'], 0.21],
  [['tofu'], 0.12], [['tempeh'], 0.19], [['paneer'], 0.18], [['halloumi', 'cheddar', 'parmesan', 'cheese'], 0.25],
  [['lentil', 'dal', 'daal', 'dhal'], 0.24], [['chickpea', 'bean'], 0.08], [['greek yogurt', 'skyr'], 0.10], [['yogurt', 'yoghurt'], 0.04],
  [['edamame'], 0.11], [['quinoa'], 0.14], [['seitan'], 0.75],
];
const UNIT_GRAMS = { g: 1, kg: 1000, mg: 0.001, oz: 28.35, ounce: 28.35, ounces: 28.35, lb: 453.6, lbs: 453.6, pound: 453.6, pounds: 453.6, cup: 200, cups: 200 };

function parseAmount(q) {
  const m = /^(\d+)\s+(\d+)\/(\d+)|^(\d+)\/(\d+)|^(\d+(?:\.\d+)?)/.exec(q.trim());
  if (!m) return { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }[q.trim()[0]] ?? 0;
  if (m[1]) return +m[1] + m[2] / m[3];
  if (m[4]) return m[4] / m[5];
  return +m[6];
}

export function servingsOf(yieldText) {
  const nums = String(yieldText || '').match(/\d+(?:\.\d+)?/g);
  if (!nums) return 2;
  const n = nums.slice(0, 2).map(Number);
  return Math.max(1, n.length === 2 ? (n[0] + n[1]) / 2 : n[0]);
}

/** Rough protein per serving in grams, from weighed ingredients and eggs. */
export function proteinPerServing(r) {
  let grams = 0;
  for (const line of r.ingredients || []) {
    const { quantity, name } = parseIngredient(line);
    if (!quantity) continue;
    const lower = name.toLowerCase();
    const amount = parseAmount(quantity);
    const unit = (quantity.match(/[a-z]+\.?$/i)?.[0] || '').replace('.', '').toLowerCase();
    if (!unit && /\beggs?\b/.test(lower)) { grams += amount * 6.3; continue; }
    const perGram = PROTEIN.find(([words]) => words.some((w) => lower.includes(w)))?.[1];
    const g = UNIT_GRAMS[unit];
    if (perGram && g) grams += amount * g * perGram;
  }
  return grams / servingsOf(r.yieldText);
}

const titleCase = (s) => s.trim().replace(/\s+/g, ' ').replace(/(^|[\s-])\p{Ll}/gu, (c) => c.toUpperCase());

/** Tags worked out from the recipe. At most 5, most useful first. */
export function smartTags(r) {
  const tags = [];
  const title = `${r.title || ''} ${r.summary || ''}`;
  const all = `${title} ${(r.ingredients || []).join(' ')}`;
  const ing = (r.ingredients || []).join(' ');
  // Plant "milks" and "butters" aren't dairy.
  const ingForDiet = ing.replace(/\b(?:coconut|almond|oat|soy|soya|rice|cashew)\s+(?:milk|cream|yogurt|yoghurt|butter)|\b(?:peanut|nut|almond|cocoa|apple)\s+butter|\bvegan\s+\w+/gi, '');

  // Cuisine: the one written on the recipe, plus its broad family ("Punjabi" → also "Indian").
  const cuisine = (r.cuisine || '').trim();
  if (cuisine) {
    tags.push(titleCase(cuisine));
    const broad = REGIONS[cuisine.toLowerCase()];
    if (broad) tags.push(broad);
  } else {
    const found = CUISINES.find(([, words]) => has(title, words)) || CUISINES.find(([, words]) => has(all, words));
    if (found) tags.push(found[0]);
  }

  if (has(title, DESSERT)) tags.push('Dessert');
  else if (has(title, BREAKFAST)) tags.push('Breakfast');
  else if (has(title, ['soup', 'broth', 'chowder', 'bisque'])) tags.push('Soup');
  else if (has(title, ['salad', 'slaw'])) tags.push('Salad');

  if ((r.ingredients || []).length) {
    if (proteinPerServing(r) >= 25) tags.push('High protein');
    const meatOrFish = has(ing, MEAT) || has(ing, FISH);
    if (!meatOrFish && !has(ing, ['stock\\b', 'broth'])) tags.push(has(ingForDiet, ANIMAL) ? 'Vegetarian' : 'Vegan');
    else if (!has(ing, MEAT) && has(ing, FISH)) tags.push('Seafood');
  }
  const t = totalMinutes(r);
  if (t > 0 && t <= 30) tags.push('Quick');
  if (has(all, ['chilli', 'chili', 'jalape', 'cayenne', 'sriracha', 'gochujang', 'harissa', 'scotch bonnet', 'spicy'])) tags.push('Spicy');

  return mergeTags(tags).slice(0, 5);
}

/** Case-insensitive de-duplication, keeping the first spelling. */
export function mergeTags(...lists) {
  const seen = new Set();
  const out = [];
  for (const t of lists.flat()) {
    const tag = titleCase(String(t || '').replace(/^#/, ''));
    const key = tag.toLowerCase();
    if (tag && tag.length <= 24 && !seen.has(key)) { seen.add(key); out.push(tag); }
  }
  return out;
}
