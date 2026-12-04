// Port of Mise/Import/HeuristicParser.swift: rule-based reader for pasted recipe text.
import { firstMatch, replace, splitLines, trimWS, minutesIn, charCount } from './text-tools.js';
import { parseIngredient } from './ingredient-line.js';
import { emptyDraft } from './recipe.js';

const INGREDIENT_HEADS = ['ingredient', "you'll need", 'you’ll need', 'you will need', 'what you need', 'shopping list'];
const STEP_HEADS = ['method', 'instruction', 'direction', 'steps', 'preparation', 'how to make', 'to make'];

export function stripBullet(s) {
  return trimWS(replace('^\\s*(?:[•\\-\\*–·▢□☐◦]|\\d+[.)](?=\\s))\\s*', s, ''));
}

export function heuristicParse(raw) {
  const d = emptyDraft();
  d.parsedBy = 'rules';
  let section = 'preamble';
  const preamble = [];
  let current = '';

  const flush = () => {
    const s = trimWS(current);
    if (s) d.steps.push(s);
    current = '';
  };

  for (const rawLine of splitLines(raw)) {
    const line = trimWS(rawLine);
    if (!line) {
      if (section === 'steps') flush();
      continue;
    }
    const lower = line.toLowerCase();
    const heading = trimWS(lower.replace(/^[#*:\-–— ]+|[#*:\-–— ]+$/g, ''));

    if (charCount(heading) < 40 && INGREDIENT_HEADS.some((h) => heading.startsWith(h))) {
      flush(); section = 'ingredients'; continue;
    }
    if (charCount(heading) < 40 && STEP_HEADS.some((h) => heading.startsWith(h))) {
      section = 'steps'; continue;
    }

    // Metadata lines can appear anywhere.
    if (charCount(line) < 80) {
      const m = d.yieldText ? null : firstMatch('^(?:serves|makes|yield[s]?|servings)\\s*:?\\s*(.+)$', line);
      if (m) {
        d.yieldText = lower.startsWith('serves') || lower.startsWith('servings') ? `${m[1]} servings` : m[1];
        continue;
      }
      if (lower.includes('prep') && d.prepMinutes === 0 && minutesIn(line) > 0) {
        d.prepMinutes = minutesIn(line); continue;
      }
      if (lower.includes('cook') && d.cookMinutes === 0 && minutesIn(line) > 0 && section !== 'steps') {
        d.cookMinutes = minutesIn(line); continue;
      }
    }

    switch (section) {
      case 'preamble':
        preamble.push(line);
        break;
      case 'ingredients':
        d.ingredients.push(stripBullet(line));
        break;
      case 'steps': {
        const m = firstMatch('^(?:step\\s*)?\\d+\\s*[.):]\\s*(.*)$', line);
        if (m) {
          flush(); current = m[1];
        } else if (line.startsWith('•') || line.startsWith('-') || line.startsWith('*')) {
          flush(); current = stripBullet(line);
        } else {
          current += (current ? ' ' : '') + line;
        }
        break;
      }
    }
  }
  flush();

  if (preamble.length) {
    d.title = replace('\\s*recipe\\s*$', preamble[0], '');
    const rest = preamble.slice(1);
    // No headings at all: guess per line.
    if (!d.ingredients.length && !d.steps.length) {
      for (const line of rest) {
        if (parseIngredient(line).quantity && charCount(line) < 90) {
          d.ingredients.push(stripBullet(line));
        } else if (charCount(line) > 40) {
          d.steps.push(replace('^\\s*\\d+[.)]\\s*', line, ''));
        } else if (!d.summary) {
          d.summary = line;
        }
      }
    } else {
      d.summary = rest[0] ?? '';
    }
  }
  return d;
}
