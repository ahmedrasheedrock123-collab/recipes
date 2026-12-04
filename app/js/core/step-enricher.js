// Port of Mise/Import/StepEnricher.swift.
// Puts ingredient quantities into the steps, so HomeView's one-step-per-screen view
// tells you *how much* to add without flipping back to the ingredient list.
//
// Rules:
// - Inline, first mention only: "Add the yogurt" → "Add 2 tbsp yogurt". Later steps stay as written.
// - A step that already has a number just before the ingredient is left alone.
// - "Divided" ingredients are skipped: the total would be wrong for any single step.
// - Count-only amounts ("2 medium tomatoes") are only inserted when the word stands on its own,
//   so "the tomato puree" doesn't become "2 tomato puree". If the step names a different word
//   than the counted one, the counted noun comes along: "2 cloves garlic".
import { parseIngredient, NON_LETTERS } from './ingredient-line.js';
import { escapeRegExp, trimWS } from './text-tools.js';

/** Words that can follow an ingredient without making it part of a compound name. */
const CONNECTORS = new Set([
  'and', 'with', 'in', 'into', 'to', 'for', 'until', 'over', 'then', 'or', 'on', 'from', 'at', 'is', 'are',
]);

// ICU's \b is Unicode-aware; JS's isn't, so use explicit letter/number lookarounds.
const W = '[\\p{L}\\p{M}\\p{N}_]';
const ALREADY_QUANTIFIED = /[\d¼½¾⅓⅔⅛]\s*[a-z.]*\s+(?:[\p{L}\p{M}\p{N}_-]+\s+)?$/iu;
const LEADING_THE = new RegExp(`(?<!${W})the\\s+(?:[\\p{L}\\p{M}\\p{N}_-]+\\s+){0,2}$`, 'iu');

export function inlineQuantities(steps, ingredients) {
  const out = [...steps];
  for (const raw of ingredients) {
    const line = parseIngredient(raw);
    if (!line.quantity || raw.toLowerCase().includes('divided')) continue;
    const hasUnit = /\p{L}/u.test(line.quantity);

    stepLoop: for (let s = 0; s < out.length; s++) {
      for (const keyword of line.keywords) {
        const re = new RegExp(`(?<!${W})${escapeRegExp(keyword)}(?!${W})`, 'iu');
        const hit = re.exec(out[s]);
        if (!hit) continue;
        const step = out[s];
        const lower = hit.index, upper = hit.index + hit[0].length;
        const before = step.slice(0, lower);

        // Already quantified ("Add 2 tbsp yogurt", "1/2 tsp finely ground salt")? Count it as done.
        if (ALREADY_QUANTIFIED.test(before)) break stepLoop;

        // Count-only amounts need the word to stand alone, not lead into a compound.
        if (!hasUnit) {
          const after = trimWS(step.slice(upper));
          const next = (after.match(/^\p{L}*/u)[0] || '').toLowerCase();
          if (next && !CONNECTORS.has(next)) break stepLoop;
        }

        // "2 garlic cloves" + "the garlic" → "2 cloves garlic": carry the counted noun along.
        let amount = line.quantity;
        if (!hasUnit) {
          const head = line.name.split(',')[0].split(NON_LETTERS).filter((w) => w).pop()?.toLowerCase();
          if (head && head !== keyword && head !== keyword + 's' && head !== keyword + 'es') {
            amount += ' ' + head;
          }
        }

        // Replace a leading "the" (up to two adjectives back), else insert before the word.
        const the = LEADING_THE.exec(before);
        if (the) {
          const adjectives = the[0].replace(/^the\s+/i, '');
          out[s] = before.slice(0, the.index) + amount + ' ' + adjectives + step.slice(lower);
        } else {
          out[s] = before + amount + ' ' + step.slice(lower);
        }
        break stepLoop;
      }
    }
  }
  return out;
}
