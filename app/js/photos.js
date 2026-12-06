// Finds a photo for a recipe that arrived without one.
// Openverse (openverse.org, run by WordPress) indexes Creative Commons photos and allows
// requests from any web page. Only the recipe's title is sent. Every photo keeps a credit
// line, which Simmer shows on the recipe and on its published page.

const API = 'https://api.openverse.org/v1/images/';
const FOOD_WORDS = /\b(food|dish|meal|recipe|curry|soup|salad|cake|bread|pasta|rice|chicken|fish|plate|bowl|cooking|dessert|breakfast)\b/i;
const STOP = new Set(['the', 'and', 'with', 'for', 'easy', 'best', 'quick', 'simple', 'recipe', 'my', 'a', 'an', 'of', 'in', 'style', 'homemade']);

/** The words worth searching for: "Easy Lemon Garlic Salmon Recipe" → ["lemon", "garlic", "salmon"]. */
export function queryWords(title) {
  return String(title || '').toLowerCase().replace(/[^\p{L}\s-]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
}

/**
 * Up to `limit` candidate photos for a recipe title, best first.
 * Each: { id, thumb, full, title, creator, license, licenseVersion, landing, credit: { text, url } }
 */
export async function findPhotos(title, { limit = 8, fetchImpl = fetch } = {}) {
  const words = queryWords(title);
  if (!words.length) return [];
  const search = async (q) => {
    const url = `${API}?q=${encodeURIComponent(q)}&page_size=20&license_type=commercial,modification&mature=false`;
    const resp = await fetchImpl(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) throw new Error(`Photo search failed (${resp.status})`);
    return (await resp.json()).results || [];
  };
  // The full title first; if that's too specific, its first two words plus "food".
  let results = await search(words.slice(0, 5).join(' '));
  if (results.length < 4 && words.length > 1) results = results.concat(await search(`${words.slice(0, 2).join(' ')} food`));

  const seen = new Set();
  return results
    .filter((r) => r.id && !seen.has(r.id) && seen.add(r.id) && (r.thumbnail || r.url))
    .filter((r) => !r.width || !r.height || (r.width >= 500 && r.width / r.height < 2.2 && r.height / r.width < 1.6))
    .map((r) => {
      const t = `${r.title || ''} ${(r.tags || []).map((x) => x.name).join(' ')}`.toLowerCase();
      const score = words.filter((w) => t.includes(w)).length * 2 + (FOOD_WORDS.test(t) ? 1 : 0);
      return { r, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ r }) => toPhoto(r));
}

export function toPhoto(r) {
  const license = `CC ${String(r.license || '').toUpperCase()}${r.license_version ? ` ${r.license_version}` : ''}`.replace('CC CC0', 'CC0').replace('CC PDM', 'Public domain');
  const name = (r.title || 'Photo').replace(/\s+/g, ' ').trim().slice(0, 80);
  return {
    id: r.id,
    thumb: r.thumbnail || `${API}${r.id}/thumb/`,
    full: r.url,
    title: name,
    creator: r.creator || '',
    landing: r.foreign_landing_url || r.url,
    credit: {
      text: `Photo: “${name}”${r.creator ? ` by ${r.creator}` : ''} (${license}) via Openverse`,
      url: r.foreign_landing_url || r.url,
    },
  };
}

/** The photo's bytes: the original if its host allows it, otherwise Openverse's own copy. */
export async function photoBlob(photo, fetchImpl = fetch) {
  // Last resort: the same photo through wsrv.nl, which any page may read.
  const relay = photo.full && !photo.full.startsWith('https://wsrv.nl/') ? `https://wsrv.nl/?url=${encodeURIComponent(photo.full)}&w=1600&h=1600&fit=inside&we&output=jpg&q=82` : null;
  for (const url of [photo.full, photo.thumb, relay]) {
    if (!url) continue;
    try {
      const resp = await fetchImpl(url, { mode: 'cors' });
      const blob = resp.ok ? await resp.blob() : null;
      if (blob && blob.type.startsWith('image/') && blob.size > 2000) return blob;
    } catch { /* try the next one */ }
  }
  throw new Error("Couldn't download that photo. Try another one.");
}
