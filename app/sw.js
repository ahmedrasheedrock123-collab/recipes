// Offline support: keep the app's own files cached. Everything else (api.github.com, the published
// recipe pages under ../r/, photos on other sites) goes straight to the network, untouched.
const VERSION = 'simmer-v12';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/db.js', 'js/art.js', 'js/icons.js',
  'js/core/text-tools.js', 'js/core/ingredient-line.js', 'js/core/step-enricher.js', 'js/core/heuristic-parser.js',
  'js/core/jsonld.js', 'js/core/recipe.js', 'js/core/page-renderer.js', 'js/core/github.js',
  'js/core/launcher.js', 'js/core/importer.js', 'js/core/steps.js', 'js/core/tags.js',
  'js/photos.js', 'js/core/scale.js', 'js/claude.js', 'js/core/claude-import.js', 'js/core/nutrition.js', 'js/core/page-reader.js', 'js/core/video-photo.js', 'js/core/claude-web.js', 'vendor/anthropic-sdk.js',
  'js/chat.js', 'js/voice.js', 'js/core/assistant.js', 'js/core/units.js', 'js/core/rich-text.js',
  'brand/simmer-icon.svg', 'brand/shakshuka.jpg',
  'icons/simmer-192.png', 'icons/simmer-512.png', 'icons/simmer-180.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const scope = new URL(self.registration.scope);

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // Stale-while-revalidate: open instantly from cache, refresh in the background for next launch.
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const key = event.request.mode === 'navigate' ? './' : event.request;
      const cached = await cache.match(key, { ignoreSearch: event.request.mode === 'navigate' });
      const fresh = fetch(event.request).then((resp) => {
        if (resp.ok && resp.type === 'basic') cache.put(key, resp.clone());
        return resp;
      }).catch(() => cached);
      return cached || fresh;
    }),
  );
});
