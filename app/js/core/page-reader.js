// When Claude can't open a recipe link itself (some sites are off-limits to Claude's web fetch,
// even when they let ordinary browsers in), Simmer opens the page for you instead, the way
// Safari would, and hands Claude the recipe as text.
//
// A web app can't read other sites directly (CORS), so the page comes through Jina Reader
// (r.jina.ai), a free service that fetches a public page and returns it with CORS allowed.
// Jina sees the link of the recipe you're importing, nothing else.
import { recipeFromHTML } from './jsonld.js';
import { htmlToText } from './text-tools.js';

export const READER = 'https://r.jina.ai/';
const MAX_TEXT = 60_000; // characters of page text for Claude when the page has no recipe data

/** The page's HTML, fetched through the reader. Throws if it can't be read. */
export async function readPage(url, { fetchImpl = globalThis.fetch, signal, timeoutMs = 45_000 } = {}) {
  const timeout = AbortSignal.timeout?.(timeoutMs);
  const both = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout;
  const res = await fetchImpl(READER + url, { headers: { 'X-Return-Format': 'html' }, signal: both });
  if (!res.ok) throw new Error(`The page couldn't be opened (${res.status}).`);
  const html = await res.text();
  if (!html.trim()) throw new Error('The page was empty.');
  return html;
}

/** The page's main photo: the recipe data's image, else og:image. https only. */
export function pageImage(html, url) {
  const fromLD = recipeFromHTML(html, url)?.imageURL;
  const og = /<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)/i.exec(html)?.[1]
    || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image/i.exec(html)?.[1];
  for (const raw of [fromLD, og]) {
    if (!raw) continue;
    try {
      const abs = new URL(raw.replace(/&amp;/g, '&'), url).href.replace(/^http:\/\//i, 'https://');
      if (abs.startsWith('https://')) return abs;
    } catch { /* not a URL */ }
  }
  return '';
}

/**
 * What Claude reads: the page's own recipe data written out plainly when it has some (short,
 * exact), otherwise the page's text.
 */
export function pageText(html, url) {
  const d = recipeFromHTML(html, url);
  if (d && (d.ingredients.length || d.steps.length)) {
    const facts = [
      d.title, d.summary,
      d.yieldText && `Makes: ${d.yieldText}`, d.cuisine && `Cuisine: ${d.cuisine}`,
      d.prepMinutes > 0 && `Prep: ${d.prepMinutes} minutes`, d.cookMinutes > 0 && `Cook: ${d.cookMinutes} minutes`,
      d.tags?.length && `Keywords: ${d.tags.join(', ')}`,
    ].filter(Boolean);
    return [
      facts.join('\n'),
      'Ingredients:\n' + d.ingredients.map((i) => `- ${i}`).join('\n'),
      'Method:\n' + d.steps.map((s, i) => `${i + 1}. ${s}`).join('\n'),
    ].join('\n\n');
  }
  return htmlToText(html).slice(0, MAX_TEXT);
}
