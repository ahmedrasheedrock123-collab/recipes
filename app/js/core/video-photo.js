// A recipe that comes from a YouTube video: its photo is the video's own thumbnail, which
// shows the actual dish (a stock-photo search by title can only find something similar).
// YouTube serves thumbnails to any web page, at i.ytimg.com/vi/<id>/<size>.jpg.

const YT = /(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/i;

/** The first YouTube video linked in some text: { id, url } or null. */
export function youtubeIn(text) {
  const m = YT.exec(String(text || ''));
  return m ? { id: m[1], url: `https://www.youtube.com/watch?v=${m[1]}` } : null;
}

/**
 * The best thumbnail of a video. The 1280-wide one exists for most videos but not all (older
 * or low-resolution uploads), so it's checked first; the 480-wide one always exists.
 */
export async function youtubeThumb(id, { fetchImpl = globalThis.fetch } = {}) {
  const big = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
  try {
    const res = await fetchImpl(big, { method: 'HEAD' });
    if (res.ok) return big;
  } catch { /* offline or blocked: use the one that always exists */ }
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** Gives a draft without a photo its video's thumbnail (and the video as its source link). */
export async function addVideoPhoto(draft, text, options) {
  const v = youtubeIn([draft.sourceURL, text].filter(Boolean).join('\n'));
  if (!v) return draft;
  if (!draft.sourceURL) draft.sourceURL = v.url;
  if (!draft.imageURL && !draft.imageData) {
    draft.imageURL = await youtubeThumb(v.id, options);
    draft.imageCredit = { text: 'Photo: thumbnail of the recipe video on YouTube', url: v.url };
  }
  return draft;
}
