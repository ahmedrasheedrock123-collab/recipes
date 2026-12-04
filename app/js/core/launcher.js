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
 * @param onPhase    (phase, extra) => void   phases: preparing, uploading, waiting{seconds}
 * @param save       async (recipe) => void  persists publish state as it changes
 * @returns the live URL (with ?v=<hash> to skip GitHub Pages' 10-minute cache)
 */
export async function publishRecipe({ recipe, settings, heroJPEG, onPhase = () => {}, save = async () => {},
  fetchImpl = globalThis.fetch?.bind(globalThis), sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = () => Date.now(), timeoutSeconds = 180 }) {
  if (!isConfigured(settings)) throw new Error('Set up publishing in Settings first.');
  onPhase('preparing');
  const publisher = publisherFor(settings, fetchImpl);
  const folder = `r/${recipe.pageSlug}/`;
  const pageURL = siteBase(settings) + folder;

  const imageHash = await shortHash(heroJPEG);
  const page = await renderPage(recipe, `${pageURL}hero.jpg?v=${imageHash}`);

  onPhase('uploading');
  if (recipe.publishedURL !== pageURL) {
    // New repo or first publish: upload everything.
    recipe.publishedImageHash = null;
    recipe.publishedHash = null;
  }
  if (recipe.publishedImageHash !== imageHash) {
    await publisher.put(folder + 'hero.jpg', heroJPEG, `Photo: ${recipe.title}`);
    recipe.publishedImageHash = imageHash;
    await save(recipe);
  }
  if (recipe.publishedHash !== page.hash) {
    await publisher.put(folder + 'index.html', page.html, `Recipe: ${recipe.title}`);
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
