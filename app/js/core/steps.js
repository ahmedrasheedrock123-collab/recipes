// Step sizing for HomeView: Start Cooking shows one step per swipe, and turns each time in a
// step into a tap-to-start timer. So a step should be one sitting at the stove: not the whole
// method on one card, and not "Stir." on its own.
//   - Long steps (a pasted paragraph) are split at sentence ends, closing a card after a
//     sentence with a time in it ("…simmer for 10 minutes."), so each card has about one timer.
//   - "Wait 5 minutes." / "Let it rest." lead into the next action, so they join the next step.
//   - Other fragments ("Stir.", "Season to taste.") finish the step before them.
//   - Two steps that both have timers, or are both a sensible size, are never merged.

export const MAX_STEP = 170;  // characters: about what reads comfortably on one HomeView card
export const MIN_STEP = 32;   // shorter than this (and without a timer) is a fragment

const TIME = /\b\d+(?:\s*(?:-|–|to)\s*\d+)?\s*(?:minutes?|mins?|hours?|hrs?|seconds?|secs?)\b/i;
const LEAD_IN = /^(?:wait|rest|let (?:it|them|the)|leave (?:it|them)|set (?:it )?aside|allow|cool)\b/i;
const hasTime = (s) => TIME.test(s);
const isFragment = (s) => s.length < MIN_STEP && !hasTime(s);
const isLeadIn = (s) => s.length < 48 && LEAD_IN.test(s);

const ABBREV = /\b(?:approx|appr|e\.g|i\.e|tbsp|tbs|tsp|oz|lb|lbs|min|mins|hr|hrs|no|vs|etc|st|pt|qt|fl)\.$/i;

/** Sentences of a step: split after . ! ? before a capital/number/quote, and at line breaks. */
export function sentences(text) {
  const out = [];
  for (const block of String(text).split(/\s*\n+\s*/)) {
    let cur = '';
    const parts = block.split(/(?<=[.!?…])\s+(?=["“(\p{Lu}\d])/u);
    for (const p of parts) {
      cur = cur ? `${cur} ${p}` : p;
      if (!ABBREV.test(cur)) { out.push(cur.trim()); cur = ''; }
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out.filter((s) => s);
}

function join(a, b) {
  const left = /[.!?…:;,]$/.test(a.trim()) ? a.trim() : a.trim() + '.';
  return `${left} ${b.trim()}`;
}

function splitLong(step) {
  if (step.length <= MAX_STEP && !step.includes('\n')) return [step];
  const parts = sentences(step);
  if (parts.length < 2) return [step.replace(/\s*\n+\s*/g, ' ')];
  const out = [];
  let cur = '';
  for (const p of parts) {
    if (cur && cur.length + 1 + p.length > MAX_STEP) { out.push(cur); cur = ''; }
    cur = cur ? `${cur} ${p}` : p;
    // A timer ends the card, unless the card is still only a fragment.
    if (hasTime(p) && cur.length >= MIN_STEP * 1.5) { out.push(cur); cur = ''; }
  }
  if (cur) out.push(cur);
  return out;
}

const canMerge = (a, b) => a.length + b.length + 2 <= MAX_STEP && !(hasTime(a) && hasTime(b));

export function splitForHomeView(steps) {
  const split = steps.map((s) => String(s).trim()).filter((s) => s).flatMap(splitLong);
  const out = [];
  let leadIn = '';
  split.forEach((raw, i) => {
    let s = raw;
    if (leadIn) { s = join(leadIn, s); leadIn = ''; }
    const next = split[i + 1];
    if (isLeadIn(s) && next !== undefined && canMerge(s, next)) { leadIn = s; return; }
    const prev = out[out.length - 1];
    if (prev !== undefined && (isFragment(s) || isFragment(prev)) && canMerge(prev, s)) out[out.length - 1] = join(prev, s);
    else out.push(s);
  });
  if (leadIn) out.push(leadIn);
  return out;
}
