// IndexedDB storage: recipes (with their plan day) and the shopping list.
// Settings live in localStorage (see settings in app.js); the token never goes into backups.

const DB_NAME = 'simmer';
const VERSION = 1;
let dbPromise;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('recipes')) db.createObjectStore('recipes', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('shopping')) db.createObjectStore('shopping', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function store(name, mode = 'readonly') {
  return (await open()).transaction(name, mode).objectStore(name);
}

export const db = {
  async all(name) { return done((await store(name)).getAll()); },
  async get(name, id) { return done((await store(name)).get(id)); },
  async put(name, value) { return done((await store(name, 'readwrite')).put(structuredClone(value))); },
  async delete(name, id) { return done((await store(name, 'readwrite')).delete(id)); },
  async clear(name) { return done((await store(name, 'readwrite')).clear()); },
  async putMany(name, values) {
    const tx = (await open()).transaction(name, 'readwrite');
    const s = tx.objectStore(name);
    for (const v of values) s.put(structuredClone(v));
    return new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  },
};

/** Ask the browser not to evict our data under storage pressure (best effort). */
export async function persist() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
