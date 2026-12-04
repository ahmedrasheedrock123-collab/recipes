// Port of Mise/Import/TextTools.swift: small regex/HTML helpers shared by the importers.
// NSRegularExpression(.caseInsensitive, .dotMatchesLineSeparators) maps to the JS flags "is".

export function regex(pattern, extra = '') {
  return new RegExp(pattern, 'is' + extra);
}

/** Capture groups of the first match (index 0 = whole match), or null. Missing groups are "". */
export function firstMatch(pattern, text) {
  const m = regex(pattern).exec(text);
  if (!m) return null;
  return Array.from(m, (g) => g ?? '');
}

export function replace(pattern, text, template) {
  // NSRegularExpression templates use $1; so do JS replacement strings.
  return text.replace(regex(pattern, 'g'), template);
}

const NAMED = [
  ['&quot;', '"'], ['&#39;', "'"], ['&apos;', "'"], ['&lt;', '<'], ['&gt;', '>'],
  ['&nbsp;', ' '], ['&frac12;', '½'], ['&frac14;', '¼'], ['&frac34;', '¾'], ['&deg;', '°'],
  ['&ndash;', '–'], ['&mdash;', '—'], ['&rsquo;', '’'], ['&lsquo;', '‘'],
  ['&rdquo;', '”'], ['&ldquo;', '“'],
  ['&amp;', '&'], // last, so "&amp;lt;" stays "&lt;"
];

export function decodeEntities(s) {
  if (!s.includes('&')) return s;
  let out = s;
  for (const [k, v] of NAMED) out = out.split(k).join(v);
  // Numeric entities: &#8217; and &#x2019;  (invalid code points are dropped, like the Swift version)
  return out.replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, num) => {
    const v = parseInt(num, hex ? 16 : 10);
    if (!Number.isFinite(v) || v > 0x10ffff || (v >= 0xd800 && v <= 0xdfff)) return '';
    return String.fromCodePoint(v);
  });
}

export function stripTags(s) {
  return decodeEntities(replace('<[^>]+>', s, '')).replace(/ /g, ' ').trim();
}

/** Visible text of a web page, one block per line. */
export function htmlToText(html) {
  let s = replace('<(script|style|noscript|svg|nav|footer|header)[^>]*>.*?</\\1>', html, ' ');
  s = replace('<br\\s*/?>|</(p|li|h[1-6]|div|tr|section|article)>', s, '\n');
  s = stripTags(s);
  return splitLines(s).map((l) => trimWS(l)).filter((l) => l).join('\n');
}

/** Swift's components(separatedBy: .newlines). */
export function splitLines(s) {
  return s.split(/\r\n|[\n\r\u000B\u000C\u0085\u2028\u2029]/);
}

/** Swift's trimmingCharacters(in: .whitespaces): spaces and tabs, not newlines. */
export function trimWS(s) {
  return s.replace(/^[\t    -   　]+|[\t    -   　]+$/g, '');
}

/** Minutes in phrases like "1 hr 30 min", "45 minutes", "1 1/2 hours". */
export function minutesIn(phrase) {
  const re = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/gis;
  let total = 0;
  for (const m of phrase.matchAll(re)) {
    const n = parseFloat(m[1]);
    if (!Number.isFinite(n)) continue;
    total += m[2].toLowerCase().startsWith('h') ? n * 60 : n;
  }
  return Math.round(total);
}

/** ISO 8601 durations such as PT1H20M or P0DT0H45M. */
export function minutesISO(iso) {
  const upper = String(iso).toUpperCase();
  if (!upper.startsWith('P')) return minutesIn(String(iso));
  let total = 0;
  let inTime = false;
  let number = '';
  for (const ch of upper.slice(1)) {
    if (ch === 'T') { inTime = true; continue; }
    if ((ch >= '0' && ch <= '9') || ch === '.') { number += ch; continue; }
    const n = parseFloat(number) || 0;
    number = '';
    switch (ch) {
      case 'D': total += n * 1440; break;
      case 'H': total += n * 60; break;
      case 'M': if (inTime) total += n; break;
      case 'S': total += n / 60; break;
    }
  }
  return Math.round(total);
}

export function isoFromMinutes(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return 'PT' + (h > 0 ? `${h}H` : '') + (m > 0 || h === 0 ? `${m}M` : '');
}

/** Recipe.format(minutes:) */
export function formatMinutes(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} hr`;
  return `${h} hr ${m} min`;
}

/** Swift String.count counts characters (grapheme-ish); code points are close enough here. */
export function charCount(s) {
  return [...s].length;
}

export function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
}
