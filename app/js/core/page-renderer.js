// Port of Mise/Publish/PageRenderer.swift.
// Builds the static page Safari on HomeView turns into "Start Cooking":
// one top-level schema.org Recipe in JSON-LD inside <head>, in the server-delivered HTML.
import { isoFromMinutes, formatMinutes } from './text-tools.js';
import { totalMinutes } from './recipe.js';
import { perServing, nutritionStale } from './nutrition.js';

export async function shortHash(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

export function escapeHTML(s) {
  return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** JSONSerialization(.prettyPrinted, .sortedKeys, .withoutEscapingSlashes), give or take whitespace. */
function sortedJSON(value) {
  const sort = (v) => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])]));
    }
    return v;
  };
  return JSON.stringify(sort(value), null, 2);
}

export function buildJSONLD(r, imageURL) {
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: r.title,
    image: [].concat(imageURL),
    author: { '@type': 'Person', name: 'Simmer recipe box' },
    recipeIngredient: r.ingredients,
    recipeInstructions: r.steps.map((text) => ({ '@type': 'HowToStep', text })),
  };
  if (r.summary) ld.description = r.summary;
  if (r.yieldText) ld.recipeYield = r.yieldText;
  if (r.cuisine) ld.recipeCuisine = r.cuisine;
  if (r.prepMinutes > 0) ld.prepTime = isoFromMinutes(r.prepMinutes);
  if (r.cookMinutes > 0) ld.cookTime = isoFromMinutes(r.cookMinutes);
  if (totalMinutes(r) > 0) ld.totalTime = isoFromMinutes(totalMinutes(r));
  if (r.sourceURL) ld.isBasedOn = r.sourceURL;
  if (r.tags?.length) ld.keywords = r.tags.join(', ');
  const per = r.nutrition && !nutritionStale(r) ? perServing(r.nutrition) : null;
  if (per) {
    ld.nutrition = {
      '@type': 'NutritionInformation',
      servingSize: r.nutrition.servingNote || `1 of ${r.nutrition.servings} servings`,
      calories: `${per.calories} calories`,
      proteinContent: `${per.protein} g`,
      carbohydrateContent: `${per.carbs} g`,
      fatContent: `${per.fat} g`,
    };
  }
  return ld;
}

function hostOf(url) {
  try { return new URL(url).host || url; } catch { return url; }
}

/** Returns { html, hash }. The hash goes in a meta tag so we can tell when Pages serves the new version. */
export async function renderPage(r, imageURL, { fallbackURL = null } = {}) {
  // "</" inside a <script> would end it early.
  const json = sortedJSON(buildJSONLD(r, fallbackURL ? [imageURL, fallbackURL] : imageURL)).replaceAll('</', '<\\/');

  const e = escapeHTML;
  const meta = [];
  if (r.yieldText) meta.push(`Makes ${r.yieldText}`);
  if (r.prepMinutes > 0) meta.push(`Prep ${formatMinutes(r.prepMinutes)}`);
  if (r.cookMinutes > 0) meta.push(`Cook ${formatMinutes(r.cookMinutes)}`);
  if (totalMinutes(r) > 0) meta.push(`Total ${formatMinutes(totalMinutes(r))}`);

  const body = `<main>
  <img class="hero" src="${e(imageURL)}" alt="${e(r.title)}"${fallbackURL
    // A photo on another site: send no referrer (some sites refuse other sites' pages), and show the artwork if it still fails.
    ? ` referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${e(fallbackURL.replaceAll("'", '%27'))}'"` : ''}>
  ${r.cuisine ? `<p class="eyebrow">${e(r.cuisine)}</p>` : ''}
  <h1>${e(r.title)}</h1>
  ${r.summary ? `<p class="lede">${e(r.summary)}</p>` : ''}
  <ul class="meta">${meta.map((m) => `<li>${e(m)}</li>`).join('')}</ul>
  <h2>Ingredients</h2>
  <ul class="ing">
${r.ingredients.map((i) => `    <li>${e(i)}</li>`).join('\n')}
  </ul>
  <h2>Steps</h2>
  <ol class="steps">
${r.steps.map((s) => `    <li>${e(s)}</li>`).join('\n')}
  </ol>
  ${r.sourceURL ? `<p class="src">Adapted from <a href="${e(r.sourceURL)}">${e(hostOf(r.sourceURL))}</a></p>` : ''}
  ${r.imageCredit?.text ? `<p class="src">${r.imageCredit.url ? `<a href="${e(r.imageCredit.url)}">${e(r.imageCredit.text)}</a>` : e(r.imageCredit.text)}</p>` : ''}
</main>`;
  const hash = await shortHash(json + body);

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="robots" content="noindex, nofollow">
  <meta name="mise-version" content="${hash}">
  <title>${e(r.title)}</title>
  <link rel="icon" type="image/png" href="../../app/icons/simmer-192.png">
  <link rel="apple-touch-icon" href="../../app/icons/simmer-180.png">
  <meta name="description" content="${e(r.summary || r.title)}">
  <script type="application/ld+json">
${json}
  </script>
  <style>
    :root { color-scheme: dark; --bg:#0b0b0d; --card:#16161a; --ink:#f5f0e6; --muted:#f5f0e68c; --saffron:#f5b842; --ember:#ed6b3d; }
    * { box-sizing: border-box; }
    body { margin:0; background:var(--bg); color:var(--ink); font:17px/1.55 -apple-system, system-ui, sans-serif; }
    main { max-width: 42rem; margin: 0 auto; padding: 0 1.1rem 3rem; }
    .hero { width:100%; max-height:50svh; object-fit:cover; border-radius:20px; margin-top:1rem; display:block; }
    .eyebrow { margin:1.1rem 0 0; color:var(--saffron); font:600 .78rem/1 ui-rounded, system-ui; letter-spacing:.14em; text-transform:uppercase; }
    h1 { font-family: ui-serif, "New York", Georgia, serif; font-weight:600; font-size:2rem; line-height:1.15; margin:.4rem 0 .5rem; }
    h2 { font-family: ui-serif, "New York", Georgia, serif; font-weight:600; margin:2rem 0 .6rem; }
    .lede { color:var(--muted); margin:0 0 1rem; }
    .meta { display:flex; flex-wrap:wrap; gap:.45rem; padding:0; margin:0; list-style:none; }
    .meta li { background:color-mix(in srgb, var(--saffron) 16%, transparent); color:var(--saffron); border-radius:999px; padding:.2rem .75rem; font:600 .85rem/1.5 ui-rounded, system-ui; }
    .ing { list-style:none; padding:0; margin:0; background:var(--card); border-radius:18px; }
    .ing li { padding:.7rem 1rem; border-bottom:1px solid #ffffff12; }
    .ing li:last-child { border-bottom:0; }
    .steps { padding:0; margin:0; list-style:none; counter-reset:s; }
    .steps li { counter-increment:s; background:var(--card); border-radius:18px; padding:1rem 1rem 1rem 3.4rem; margin:.6rem 0; position:relative; }
    .steps li::before { content:counter(s); position:absolute; left:1rem; top:1rem; width:1.7rem; height:1.7rem; border-radius:50%; background:linear-gradient(135deg,var(--saffron),var(--ember)); color:#141414; font:700 .85rem/1.7rem ui-rounded, system-ui; text-align:center; }
    .src { color:var(--muted); font-size:.85rem; margin-top:2rem; }
    .src a { color:var(--saffron); }
    @media (max-height: 600px) { .hero { max-height: 42svh; } h1 { font-size: 1.6rem; } }
  </style>
</head>
<body>
${body}
</body>
</html>
`;
  return { html, hash };
}
