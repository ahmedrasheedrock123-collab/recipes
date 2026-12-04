// Port of the publish half of Mise/Publish/HomeViewLauncher.swift:
// publish the page → wait until GitHub Pages serves it. Opening Safari is the UI's job,
// because a web app may only open Safari from a tap (see openInSafari in app.js).
import { renderPage, shortHash } from './page-renderer.js';
import { GitHubPublisher, siteBase } from './github.js';
import { makeSlug } from './recipe.js';

export const isConfigured = (s) => !!(s.owner?.trim() && s.repo?.trim() && s.token?.trim());

export function publisherFor(s, fetchImpl) {
  return new GitHubPublisher({ owner: s.owner.trim(), repo: s.repo.trim(), branch: (s.branch || '').trim() || 'main', token: s.token.trim(), fetch: fetchImpl });
}

/**
 * @param recipe     the stored recipe (mutated: published* fields)
 * @param heroJPEG   Uint8Array of the hero photo (or generated artwork)
 * @param photoURL   the recipe's own photo on another site, when the app couldn't download it
 *                   (most sites don't allow that). The page shows it straight from that site and
 *                   falls back to hero.jpg (the artwork) if that site refuses.
 * @param onPhase    (phase, extra) => void   phases: preparing, uploading, waiting{seconds}
 * @param save       async (recipe) => void  persists publish state as it changes
 * @returns the live URL (with ?v=<hash> to skip GitHub Pages' 10-minute cache)
 */
export async function publishRecipe({ recipe, settings, heroJPEG, photoURL = null, onPhase = () => {}, save = async () => {},
  fetchImpl = globalThis.fetch?.bind(globalThis), sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = () => Date.now(), timeoutSeconds = 180 }) {
  if (!isConfigured(settings)) throw new Error('Set up publishing in Settings first.');
  onPhase('preparing');
  const publisher = publisherFor(settings, fetchImpl);
  const folder = `r/${recipe.pageSlug}/`;
  const pageURL = siteBase(settings) + folder;

  const imageHash = await shortHash(heroJPEG);
  const heroURL = `${pageURL}hero.jpg?v=${imageHash}`;
  const remote = /^https:\/\//i.test(photoURL || '') ? photoURL : null;
  const page = await renderPage(recipe, remote || heroURL, { fallbackURL: remote ? heroURL : null });

  onPhase('uploading');
  if (recipe.publishedURL !== pageURL) {
    // New repo or first publish: upload everything.
    recipe.publishedImageHash = null;
    recipe.publishedHash = null;
  }
  const changed = {};
  if (recipe.publishedImageHash !== imageHash) changed[folder + 'hero.jpg'] = heroJPEG;
  if (recipe.publishedHash !== page.hash) changed[folder + 'index.html'] = page.html;
  if (Object.keys(changed).length) {
    // One commit → one GitHub Pages build.
    await publisher.putFiles(changed, `Recipe: ${recipe.title}`);
    recipe.publishedImageHash = imageHash;
    recipe.publishedHash = page.hash;
  }
  recipe.publishedURL = pageURL;
  await save(recipe);

  const liveURL = `${pageURL}?v=${page.hash}`;
  await waitUntilLive(liveURL, page.hash, { onPhase, fetchImpl, sleep, now, timeoutSeconds });
  return liveURL;
}

export async function waitUntilLive(url, marker, { onPhase, fetchImpl, sleep, now, timeoutSeconds }) {
  const start = now();
  for (;;) {
    const elapsed = Math.floor((now() - start) / 1000);
    onPhase('waiting', { seconds: elapsed });
    try {
      const resp = await fetchImpl(url, { cache: 'no-store' });
      if (resp.status === 200 && (await resp.text()).includes(marker)) return;
    } catch { /* not there yet */ }
    if (elapsed > timeoutSeconds) {
      throw new Error("GitHub Pages didn't serve the page within 3 minutes. Check that Pages is on for the repo, then try again.");
    }
    await sleep(3000);
  }
}

export async function unpublishRecipe({ recipe, settings, fetchImpl }) {
  if (isConfigured(settings)) {
    const p = publisherFor(settings, fetchImpl);
    const folder = `r/${recipe.pageSlug}/`;
    try { await p.delete(folder + 'index.html', `Remove: ${recipe.title}`); } catch { /* best effort, like the app */ }
    try { await p.delete(folder + 'hero.jpg', `Remove photo: ${recipe.title}`); } catch { /* ditto */ }
  }
  recipe.publishedURL = null;
  recipe.publishedHash = null;
  recipe.publishedImageHash = null;
  recipe.pageSlug = makeSlug(); // a fresh link next time
  return recipe;
}
