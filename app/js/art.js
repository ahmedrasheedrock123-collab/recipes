// Port of GeneratedArt + HomeViewGlyph from Mise/Theme/Theme.swift, drawn as SVG.
// Every recipe without a photo gets a stable gradient "plate" with a little glyph.

const rgb = (r, g, b) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
const PALETTES = [
  [[0.16, 0.07, 0.05], [0.42, 0.15, 0.08], [0.98, 0.62, 0.30]],
  [[0.04, 0.11, 0.10], [0.10, 0.30, 0.24], [0.55, 0.88, 0.68]],
  [[0.08, 0.07, 0.17], [0.22, 0.17, 0.42], [0.98, 0.78, 0.40]],
  [[0.15, 0.04, 0.09], [0.40, 0.10, 0.20], [1.00, 0.60, 0.62]],
  [[0.10, 0.10, 0.04], [0.30, 0.28, 0.10], [0.95, 0.82, 0.36]],
  [[0.04, 0.08, 0.14], [0.10, 0.22, 0.36], [0.55, 0.80, 1.00]],
].map(([deep, base, glow]) => ({ deep: rgb(...deep), base: rgb(...base), glow: rgb(...glow) }));

/** Same djb2 as the Swift version (64-bit wrapping Int), so a title gets the same colours. */
export function seedHash(seed) {
  let h = 5381n;
  for (const ch of seed) h = BigInt.asIntN(64, (h << 5n) + h + BigInt(ch.codePointAt(0)));
  return Number(h & 0x7fffffffn);
}

// Original line glyphs on a 24×24 grid (stroke-only, round caps).
const GLYPHS = {
  cake: '<path d="M4 20h16M5 20v-6.5a1.5 1.5 0 0 1 1.5-1.5h11a1.5 1.5 0 0 1 1.5 1.5V20"/><path d="M5 15.5c1.2 1.2 2.4 1.2 3.5 0s2.3-1.2 3.5 0 2.3 1.2 3.5 0 2.3-1.2 3.5 0"/><path d="M8 12V9.5M12 12V9.5M16 12V9.5"/><path d="M8 7.2c-.6-.6-.6-1.4 0-2.2.6.8.6 1.6 0 2.2zM12 7.2c-.6-.6-.6-1.4 0-2.2.6.8.6 1.6 0 2.2zM16 7.2c-.6-.6-.6-1.4 0-2.2.6.8.6 1.6 0 2.2z"/>',
  fish: '<path d="M3 12c2.6-4 6-5.5 9.5-5.5S18 8.6 20 12c-2 3.4-4 5.5-7.5 5.5S5.6 16 3 12z"/><path d="M3 12 1.5 8.5M3 12l-1.5 3.5"/><circle cx="15.5" cy="10.8" r=".9"/><path d="M10 9.5c.8 1.6.8 3.4 0 5"/>',
  leaf: '<path d="M5 19C4 11 9 5 19 4.5 19.5 14 14 20 5 19z"/><path d="M5 19c3.5-4.5 7-8 11-11"/>',
  cup: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9z"/><path d="M16 10.5h1.5a2.2 2.2 0 0 1 0 4.4H16"/><path d="M3.5 21h14"/><path d="M8.5 6.5c-.7-.8-.7-1.7 0-2.5M12 6.5c-.7-.8-.7-1.7 0-2.5"/>',
  carrot: '<path d="M14.5 9.5 4 20.5c-.5.5-1.3-.2-.9-.8L13 8.5"/><path d="M13 8.5a2.6 2.6 0 0 1 3.7 3.7L14.5 9.5"/><path d="M16 8l3.5-3.5M15 6.5 16.5 3M17.5 9 21 7.5"/><path d="M8 15l1.5 1.5M10.5 12.5 12 14"/>',
  flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.4 1.9 1.4 3 2.6 3.6C12 7 13 4.5 15.2 3c-.3 3 1.1 5 2.3 6.9 1 1.5 1.5 3 1.5 4.6 0 3.8-2.8 6.5-7 6.5z"/><path d="M12 21c-1.7 0-2.8-1.2-2.8-2.8 0-1.8 1.6-2.6 2.2-4.2 1.4 1 3.3 2.4 3.3 4.4 0 1.5-1.2 2.6-2.7 2.6z"/>',
  fork: '<path d="M7 3v6.5a2 2 0 0 0 2 2v9.5M11 3v6.5a2 2 0 0 1-2 2M9 3v5.5"/><path d="M16.5 21V3c-2 1.5-3 4.5-3 8 0 1.2.8 2 2 2h1"/>',
};

export function glyphFor(seed) {
  const t = seed.toLowerCase();
  const table = [
    [['cake', 'cookie', 'brownie', 'dessert', 'pie', 'tart', 'muffin', 'pudding'], 'cake'],
    [['fish', 'salmon', 'prawn', 'shrimp', 'tuna', 'cod'], 'fish'],
    [['salad', 'veg', 'spinach', 'kale', 'herb', 'green'], 'leaf'],
    [['coffee', 'tea', 'latte', 'chai', 'drink', 'smoothie'], 'cup'],
    [['carrot', 'soup', 'stew', 'broth'], 'carrot'],
    [['curry', 'masala', 'chili', 'chilli', 'spicy', 'tikka', 'grill', 'bbq'], 'flame'],
  ];
  return table.find(([words]) => words.some((w) => t.includes(w)))?.[1] ?? 'fork';
}

let uid = 0;
/** A complete <svg>, w×h, sliced to fill whatever box it's in. */
export function artSVG(seed, w = 400, h = 400) {
  const p = PALETTES[seedHash(seed || 'Simmer') % PALETTES.length];
  const side = Math.min(w, h);
  const id = `a${++uid}`;
  const glowR = side * 0.6;
  const gx = w / 2 + w * 0.22, gy = h / 2 - h * 0.2;
  const ringW = Math.max(1, side * 0.012);
  const ringR = side * 0.31 - ringW / 2;
  const g = side * 0.24; // glyph box
  const scale = g / 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs>
<linearGradient id="${id}l" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.base}"/><stop offset="1" stop-color="${p.deep}"/></linearGradient>
<radialGradient id="${id}r"><stop offset="0" stop-color="${p.glow}" stop-opacity=".55"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient>
<filter id="${id}f" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><feGaussianBlur in="SourceGraphic" stdDeviation="${(side * 0.03).toFixed(2)}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<rect width="${w}" height="${h}" fill="url(#${id}l)"/>
<circle cx="${gx}" cy="${gy}" r="${glowR}" fill="url(#${id}r)"/>
<circle cx="${w / 2}" cy="${h / 2}" r="${ringR}" fill="none" stroke="${p.glow}" stroke-opacity=".22" stroke-width="${ringW}"/>
<g filter="url(#${id}f)"><g transform="translate(${w / 2 - g / 2} ${h / 2 - g / 2}) scale(${scale})" fill="none" stroke="${p.glow}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[glyphFor(seed || '')]}</g></g>
</svg>`;
}

/** Rasterises the artwork to JPEG bytes (the hero image when a recipe has no photo). */
export async function artJPEG(seed, w = 1200, h = 900) {
  const svg = artSVG(seed, w, h);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(img, 0, 0, w, h);
  return canvasJPEG(canvas, 0.85);
}

export async function canvasJPEG(canvas, quality) {
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
  return new Uint8Array(await blob.arrayBuffer());
}

/** A rounded-square display on a stand: our original drawing of a kitchen screen. */
export function homeViewGlyph(size = 20) {
  return `<svg class="hv-glyph" width="${size}" height="${size}" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
<rect x="1" y="1.2" width="18" height="14.4" rx="4.6" fill="none" stroke="currentColor" stroke-width="2"/>
<rect x="5.2" y="5.9" width="9.2" height="1.6" rx=".8"/><rect x="5.2" y="9.2" width="6.4" height="1.6" rx=".8" opacity=".6"/>
<rect x="5.6" y="17.4" width="8.8" height="1.8" rx=".9"/></svg>`;
}
