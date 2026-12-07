// Simmer web app: screens, navigation and actions. No framework: each screen is a function
// returning HTML, clicks are routed through data-action attributes.
import { db, persist } from './db.js';
import { icon } from './icons.js';
import { artSVG, artJPEG, canvasJPEG, homeViewGlyph } from './art.js';
import { parseIngredient } from './core/ingredient-line.js';
import { formatMinutes } from './core/text-tools.js';
import { escapeHTML as esc } from './core/page-renderer.js';
import { PARSE_SOURCES, newRecipe, emptyDraft, draftFromRecipe, applyDraft, metaLine, totalMinutes, starterRecipe } from './core/recipe.js';
import { importText, importPayload, looksLikePayload, linkIn, finishDraft } from './core/importer.js';
import { splitForHomeView } from './core/steps.js';
import { publishRecipe, unpublishRecipe, isConfigured, publisherFor } from './core/launcher.js';
import { guessRepoFromLocation, siteBase } from './core/github.js';
import { smartTags, mergeTags } from './core/tags.js';
import { findPhotos, photoBlob } from './photos.js';
import { addVideoPhoto } from './core/video-photo.js';
import { scaleIngredient, scaleStep, baseServings, scaledRecipe } from './core/scale.js';
import { importWithClaude, tidyWithClaude, nutritionWithClaude, checkKey, CLAUDE_MODELS, webPhotosWithClaude } from './claude.js';
import { ASSISTANT } from './core/assistant.js';
import { createChat } from './chat.js';
import { perServing, nutritionStale, nutritionBasis } from './core/nutrition.js';
import { metricRecipe } from './core/units.js';

// ───────────────────────── Settings (localStorage) ─────────────────────────

const SETTINGS_KEY = 'simmer.settings';
function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch { /* fresh */ }
  const guess = guessRepoFromLocation(location) || {};
  return {
    owner: s.owner ?? guess.owner ?? '',
    repo: s.repo ?? guess.repo ?? '',
    branch: s.branch ?? 'main',
    customBase: s.customBase ?? '',
    token: s.token ?? '',
    quantitiesInSteps: s.quantitiesInSteps ?? true,
    splitSteps: s.splitSteps ?? true,
    claudeKey: s.claudeKey ?? '',
    claudeModel: CLAUDE_MODELS[s.claudeModel] ? s.claudeModel : 'fast',
    speakReplies: s.speakReplies ?? false,
    remindersShortcut: s.remindersShortcut ?? '',
    forceSafari: s.forceSafari ?? true,
    prepareAhead: s.prepareAhead ?? true,
  };
}
const settings = loadSettings();
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

// ───────────────────────── State ─────────────────────────

const state = {
  recipes: [],
  shopping: [],
  filter: 'all',
  cuisine: '',          // the Cuisine dropdown on Recipes ('' = all)
  tag: '',              // the Type dropdown ('' = all)
  search: '',
  detail: { id: null, section: 'ingredients', checked: new Set(), listed: new Set(), current: null },
  edit: null,           // { mode: 'new' | 'existing', id, draft, fromPayload, note }
  addText: '',
  launch: null,         // { id, phase, seconds, liveURL, error }
  setupLog: [], setupError: null, checking: false,
  photoFinder: { busy: false, results: null, error: null, picking: null, open: false },
  claude: { busy: false, phase: '', controller: null, keyCheck: null },
  ai: { id: null, kind: null, controller: null, error: null }, // Claude on a saved recipe: 'tidy' | 'nutrition'
};
const hasClaude = () => !!settings.claudeKey.trim();

// Basil, the chat assistant (js/chat.js), with the parts of the app it uses.
const chat = createChat({
  state, settings, saveSettings, hasClaude,
  artwork: (...a) => artwork(...a), flash: (t) => flash(t), render: () => render(), route: () => route(), go: (h) => go(h),
  saveRecipe: (r) => saveRecipe(r), saveShop: (i) => saveShop(i), newShopItem: (...a) => newShopItem(...a),
  openSheet: (...a) => openSheet(...a), closeSheet: () => closeSheet(),
  importLink: (url) => { state.addText = url; go('#/add'); runWithClaude({ url }); },
  recipeChanged: (r) => prepareAhead(r),
  addRecipe: async (fields) => {
    const d = finishDraft({ ...emptyDraft(), ...fields, parsedBy: 'basil' }, { ...settings, enrich: true });
    const r = applyDraft(newRecipe(), d);
    await saveRecipe(r);
    prepareAhead(r, { onlyIfNew: true });
    photoInBackground(r.id);
    return r;
  },
});

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const $ = (sel, root = document) => root.querySelector(sel);
const byId = (id) => state.recipes.find((r) => r.id === id);
const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function saveRecipe(r) {
  await db.put('recipes', r);
  const i = state.recipes.findIndex((x) => x.id === r.id);
  if (i >= 0) state.recipes[i] = r; else state.recipes.unshift(r);
}
async function deleteRecipe(r) {
  await db.delete('recipes', r.id);
  state.recipes = state.recipes.filter((x) => x.id !== r.id);
}
async function saveShop(item) {
  await db.put('shopping', item);
  const i = state.shopping.findIndex((x) => x.id === item.id);
  if (i >= 0) state.shopping[i] = item; else state.shopping.push(item);
}

// ───────────────────────── Routing ─────────────────────────

function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, id] = h.split('/');
  return { name: name || 'home', id: id ? decodeURIComponent(id) : null };
}
const go = (hash) => { location.hash = hash; };

let lastRoute = '';
function render() {
  const r = route();
  const key = r.name + '/' + (r.id || '');
  const view = $('#view');
  const screens = { home: homeView, r: detailView, edit: editView, review: editView, add: addView, plan: planView, shop: shopView, settings: settingsView, basil: chat.view };
  const name = screens[r.name] ? r.name : 'home';
  view.innerHTML = screens[name](r);
  document.body.dataset.route = name;
  const tabs = { home: 'home', r: 'home', plan: 'plan', shop: 'shop', basil: 'basil', add: 'add' };
  document.body.classList.toggle('no-tabs', ['edit', 'review', 'add'].includes(r.name));
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tabs[r.name]));
  renderToast();
  if (key !== lastRoute) {
    window.scrollTo(0, 0); lastRoute = key; onScroll();
    if (r.name === 'r') photoInBackground(r.id);
    if (r.name === 'basil') chat.shown();
  }
  view.querySelectorAll('textarea[data-autosize]').forEach(autosize);
}

// ───────────────────────── Pieces ─────────────────────────

function artwork(r, w = 400, h = 400) {
  const title = r.title || 'New';
  const img = r.imageData || (r.imageURL || '').replace(/^http:\/\//i, 'https://');
  // The generated plate sits underneath, so a broken photo link still looks finished.
  return `<div class="art">${artSVG(title, w, h)}${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</div>`;
}

function ingredientText(line) {
  const p = parseIngredient(line);
  return p.quantity ? `<span class="qty">${esc(p.quantity)}</span> ${esc(p.name)}` : esc(line);
}

/** A step with its times (timers on HomeView) and quantities picked out in colour. */
const STEP_PATTERN = /(\b\d+(?:\s*(?:-|–|to)\s*\d+)?\s*(?:minutes?|mins?|hours?|hrs?|seconds?|secs?)\b)|((?:\b\d+\s+)?\b\d+(?:[./]\d+)?\s*(?:g|kg|ml|l|tsp|tbsp|cups?|oz|lbs?|cloves?)\b|[¼½¾⅓⅔])/gis;
function stepHTML(s) {
  let out = '', last = 0;
  for (const m of s.matchAll(STEP_PATTERN)) {
    out += esc(s.slice(last, m.index));
    out += `<span class="${m[1] ? 't-time' : 't-qty'}">${esc(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
}

function greeting() {
  const h = new Date().getHours();
  return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
}

/** The big question on Recipes, for the time of day. */
function headline() {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return 'What’s for<br>breakfast?';
  if (h >= 11 && h < 15) return 'What’s for<br>lunch?';
  if (h >= 15 && h < 17) return 'Something good<br>for later?';
  if (h >= 17 && h < 22) return 'What are we<br>cooking tonight?';
  return 'Fancy a<br>late-night bite?';
}

// ───────────────────────── Recipes (home) ─────────────────────────

const FILTERS = [['all', 'All'], ['favorites', 'Favorites', 'heart']];

function filtered() {
  const q = state.search.trim().toLowerCase();
  return [...state.recipes]
    .sort((a, b) => b.createdAt - a.createdAt)
    .filter((r) => state.filter !== 'favorites' || r.isFavorite)
    .filter((r) => !state.cuisine || inCuisine(r, state.cuisine))
    .filter((r) => !state.tag || (r.tags || []).some((t) => t.toLowerCase() === state.tag.toLowerCase()))
    .filter((r) => !q || r.title.toLowerCase().includes(q) || r.cuisine.toLowerCase().includes(q)
      || (r.tags || []).some((t) => t.toLowerCase().includes(q)) || r.ingredients.some((i) => i.toLowerCase().includes(q)));
}

// The two dropdowns on Recipes. A recipe's cuisine is its Cuisine field, or a tag naming a
// cuisine used elsewhere in the box ("Indian"); every other tag is a type of dish ("Curry",
// "Quick", "Vegetarian").
const cap = (t) => t.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
function cuisineNames() {
  const names = new Map();
  for (const r of state.recipes) { const c = String(r.cuisine || '').trim(); if (c) names.set(c.toLowerCase(), cap(c)); }
  return names;
}
const inCuisine = (r, c) => {
  const k = c.toLowerCase();
  return String(r.cuisine || '').trim().toLowerCase() === k || (r.tags || []).some((t) => t.toLowerCase() === k);
};
/** [[value, label, count]] for a dropdown, most used first. */
function pickOptions(kind) {
  const cuisines = cuisineNames(), count = new Map();
  const add = (key, label) => { const e = count.get(key) || [label, 0]; e[1]++; count.set(key, e); };
  for (const r of state.recipes) {
    const seen = new Set();
    if (kind === 'cuisine') {
      for (const k of cuisines.keys()) if (inCuisine(r, k) && !seen.has(k)) { seen.add(k); add(k, cuisines.get(k)); }
    } else {
      for (const t of r.tags || []) { const k = t.toLowerCase(); if (!cuisines.has(k) && !seen.has(k)) { seen.add(k); add(k, cap(t)); } }
    }
  }
  return [...count.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, n]) => [label, label, n]);
}
function pickHTML(id, kind, value, allLabel) {
  const opts = pickOptions(kind);
  if (!opts.length) return '';
  return `<label class="pick ${value ? 'on' : ''}"><select id="${id}" aria-label="${allLabel}">
    <option value="">${allLabel}</option>${opts.map(([v, label, n]) => `<option value="${esc(v)}" ${value.toLowerCase() === v.toLowerCase() ? 'selected' : ''}>${esc(label)} (${n})</option>`).join('')}
  </select>${icon('down', 14)}</label>`;
}

// The steam mark, drawn in the current colour.
const MARK = '<svg width="26" height="26" viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><path stroke-width="7" d="M59 15c-14 5-22 12-20 21 2 8 19 11 20 20 1 8-7 14-20 17"/><path stroke-width="4" d="M69 29c-5 3-7 7-4 12m-39 8c5 4 5 9 1 14"/><path stroke-width="5" d="M25 81h46"/></svg>';

function homeView() {
  const picks = pickHTML('pick-cuisine', 'cuisine', state.cuisine, 'Cuisine') + pickHTML('pick-tag', 'tag', state.tag, 'Type');
  return `<div class="page">
    <header class="home-top"><span class="brand">${MARK}Simmer</span><a class="icon-btn" href="#/settings" aria-label="Settings">${icon('gear', 20)}</a></header>
    <p class="eyebrow">${greeting()}</p>
    <h1 class="display">${headline()}</h1>
    ${state.recipes.length ? `
      <label class="search">${icon('search', 18)}<input type="search" id="search" placeholder="Search your recipes" value="${esc(state.search)}" autocomplete="off" enterkeyhint="search"></label>
      <div class="filters">
        ${FILTERS.map(([k, label, ic]) => `<button class="chip ${state.filter === k ? 'on' : ''}" data-action="filter" data-filter="${k}" aria-pressed="${state.filter === k}">${ic ? icon(ic, 15) : ''}${label}</button>`).join('')}
        ${picks}
        ${state.cuisine || state.tag ? `<button class="pick-clear" data-action="clear-picks" aria-label="Clear filters">${icon('x', 14, 2.4)}</button>` : ''}
      </div>
      <div id="grid">${gridHTML()}</div>` : emptyKitchen()}
  </div>`;
}

function gridHTML() {
  const list = filtered();
  if (!list.length) {
    const searching = !!state.search.trim();
    const picking = !!(state.cuisine || state.tag);
    return `<div class="nothing"><strong>${searching || picking ? 'No matches' : 'Nothing here yet'}</strong>${searching ? 'Try another ingredient or title.' : picking ? 'No recipe fits all of those. Try clearing a filter.' : 'Tap the heart on a recipe to keep it here.'}</div>`;
  }
  return `<div class="grid">${list.map((r) => `
    <a class="card-btn" href="#/r/${encodeURIComponent(r.id)}">
      <div class="thumb">${artwork(r, 328, 400)}
        <button class="fav ${r.isFavorite ? 'on' : ''}" data-action="fav" data-id="${r.id}" aria-label="${r.isFavorite ? 'Unfavorite' : 'Favorite'}">${icon(r.isFavorite ? 'heartFill' : 'heart', 16, 2.2)}</button>
      </div>
      <div class="card-title">${esc(r.title || 'Untitled')}</div>
      <div class="card-meta">${esc(metaLine(r))}</div>
    </a>`).join('')}</div>`;
}

function emptyKitchen() {
  return `<div class="empty">
    <div class="empty-art"><div class="art"><img src="brand/shakshuka.jpg" alt="Eggs poaching in a skillet of tomato sauce"></div></div>
    <h2>Start your recipe box</h2>
    <p>Paste a link or a recipe and Simmer turns it into clear steps with a photo, ready to cook from.</p>
    <div class="stack">
      <a class="btn-accent" href="#/add">${icon('plus', 18, 2.4)} Add a recipe</a>
      <button class="btn-quiet wide" data-action="sample">Try a sample recipe</button>
    </div>
  </div>`;
}

// ───────────────────────── Recipe detail ─────────────────────────

function detailView({ id }) {
  const r = byId(id);
  if (!r) return `<div class="page"><div class="topbar"><a class="icon-btn" href="#/" aria-label="Back">${icon('back')}</a></div><div class="nothing"><strong>Recipe not found</strong>It may have been deleted.</div></div>`;
  const d = state.detail;
  if (d.id !== r.id) {
    Object.assign(d, { id: r.id, section: 'ingredients', checked: new Set(), listed: new Set(), current: null, servings: null, breakdown: false });
    prepareAhead(r, { onlyIfNew: true });
  }
  const base = baseServings(r.yieldText), serves = d.servings || base, factor = base ? serves / base : 1;
  const busy = isBusy(r);
  const pills = [];
  if (r.prepMinutes > 0) pills.push(['hourglass', `Prep ${formatMinutes(r.prepMinutes)}`]);
  if (r.cookMinutes > 0) pills.push(['flame', `Cook ${formatMinutes(r.cookMinutes)}`]);
  const label = [totalMinutes(r) > 0 && formatMinutes(totalMinutes(r)), base ? '' : servesText(r.yieldText), r.cuisine].filter(Boolean);
  const src = PARSE_SOURCES[r.parsedBy] || PARSE_SOURCES.manual;
  let host = '';
  try { host = r.sourceURL ? new URL(r.sourceURL).host : ''; } catch { host = r.sourceURL; }

  return `<div class="float-bar" id="floatbar">
      <a class="icon-btn" href="#/" aria-label="Back">${icon('back')}</a>
      <span class="spacer"></span>
      <button class="hv-btn" data-action="homeview" data-id="${r.id}" ${busy ? 'disabled' : ''} aria-label="Open on HomeView">${busy ? '<span class="spinner"></span>' : homeViewGlyph(17)} HomeView</button>
      <button class="icon-btn" data-action="more" data-id="${r.id}" aria-label="More">${icon('more')}</button>
    </div>
    <div class="page flush">
    <div class="detail-hero">${artwork(r, 720, 800)}</div>
    <div class="detail-body">
      <div>
        ${label.length ? `<p class="eyebrow">${label.map(esc).join(' &nbsp;·&nbsp; ')}</p>` : ''}
        <h1 class="detail-title">${esc(r.title)}</h1>
        ${r.summary ? `<p class="summary">${esc(r.summary)}</p>` : ''}
        ${nutritionHTML(r)}
        ${pills.length ? `<div class="pills">${pills.map(([ic, t]) => `<span class="pill">${icon(ic, 13, 2.2)}${esc(t)}</span>`).join('')}</div>` : ''}
        ${r.tags?.length ? `<div class="tag-row">${r.tags.map((t) => `<a class="tag-chip" href="#/" data-action="filter-tag" data-tag="${esc(t)}">${esc(t)}</a>`).join('')}</div>` : ''}
      </div>
      <div>
        <button class="cook-btn" data-action="homeview" data-id="${r.id}" ${busy ? 'disabled' : ''}>${homeViewGlyph(18)} Cook on HomeView</button>
        <p class="cook-sub">${r.publishedURL ? 'Page is live · opens in Safari for Handoff' : 'Publishes a cook-along page and opens it in Safari'}</p>
      </div>
      ${base ? `<div class="servings card">
        <span><b>${servesNoun(r.yieldText, serves)}</b>${factor !== 1 ? `<small>Recipe makes ${base} · amounts adjusted</small>` : '<small>Tap − or + to scale it</small>'}</span>
        <span class="stepper big">
          <button data-action="servings" data-delta="-1" aria-label="Fewer" ${serves <= 1 ? 'disabled' : ''}>−</button>
          <output aria-live="polite">${serves}</output>
          <button data-action="servings" data-delta="1" aria-label="More" ${serves >= 99 ? 'disabled' : ''}>+</button>
        </span>
        ${factor !== 1 ? `<button class="mini-btn" data-action="servings-reset">Reset</button>` : ''}
      </div>` : ''}
      <div class="segment" role="tablist">
        <button class="${d.section === 'ingredients' ? 'on' : ''}" data-action="section" data-section="ingredients" role="tab">Ingredients<i>${r.ingredients.length}</i></button>
        <button class="${d.section === 'steps' ? 'on' : ''}" data-action="section" data-section="steps" role="tab">Steps<i>${r.steps.length}</i></button>
      </div>
      ${d.section === 'ingredients' ? `
        <div class="stack">
          <ul class="rows card">${r.ingredients.map((line, i) => `
            <li class="ing-row"><button class="row-btn ${d.checked.has(i) ? 'done' : ''}" data-action="check" data-index="${i}" aria-pressed="${d.checked.has(i)}">
              <span class="check">${d.checked.has(i) ? icon('check', 14, 3) : ''}</span><span class="line-text">${ingredientText(scaleIngredient(line, factor))}</span></button>
              <button class="row-add ${d.listed.has(i) ? 'on' : ''}" data-action="list-one" data-index="${i}" ${d.listed.has(i) ? 'disabled' : ''} aria-label="${d.listed.has(i) ? 'On your shopping list' : 'Add to shopping list'}">${icon(d.listed.has(i) ? 'check' : 'basket', 17, d.listed.has(i) ? 2.6 : 1.9)}</button>
            </li>`).join('')}</ul>
          <p class="group-foot">Tick what you already have. Tap a basket to put just that item on your shopping list.</p>
          ${(() => {
            const need = r.ingredients.filter((_, i) => !d.checked.has(i) && !d.listed.has(i)).length;
            return `<button class="btn-quiet wide" data-action="to-list" data-id="${r.id}" ${need ? '' : 'disabled'}>${icon(need ? 'basket' : 'check', 18)} ${!need ? 'All on your shopping list' : d.checked.size ? `Add the ${need} I don’t have` : 'Add all to shopping list'}</button>`;
          })()}
        </div>` : `
        <div class="stack">
          <ol class="steps-list">${r.steps.map((s, i) => `
            <li><button class="step ${d.current === i ? 'current' : ''}" data-action="step" data-index="${i}"><span class="num">${i + 1}</span><span>${stepHTML(scaleStep(s, factor))}</span></button></li>`).join('')}</ol>
          <p class="group-foot">Tap a step to keep your place. Times in orange become tap-to-start timers on HomeView.${factor !== 1 ? ' Weights and spoons in the steps are adjusted for your servings; check counts like “2 onions” against the ingredients.' : ''}</p>
        </div>`}
      ${claudeCardHTML(r)}
      <div class="foot">
        <span>${icon(src.icon, 14)} ${esc(src.label)}</span>
        ${r.sourceURL ? `<a href="${esc(r.sourceURL)}" target="_blank" rel="noopener">${icon('link', 14)} Original: ${esc(host)}</a>` : ''}
      </div>
    </div></div>`;
}

/** The stepper's label: "4 servings", "12 cookies". */
function servesNoun(yieldText, n) {
  const word = (String(yieldText).match(/\d+(?:\s*[-–]\s*\d+)?\s*([^\d,(]+)/)?.[1] || '').trim().toLowerCase();
  if (!word || /^(servings?|people|persons?|portions?)$/.test(word)) return `${n} serving${n === 1 ? '' : 's'}`;
  return `${n} ${word}`;
}

/** "4 servings" → "Serves 4"; "12 cookies" → "Makes 12 cookies". */
function servesText(y) {
  const t = String(y || '').trim();
  if (!t) return '';
  const m = t.match(/^(?:serves\s*)?(\d+(?:\s*[-–]\s*\d+)?)\s*(?:servings?|people|persons?|portions?)?$/i);
  return m ? `Serves ${m[1].replace(/\s+/g, '')}` : `Makes ${t}`;
}

const fmtG = (g) => (g < 10 && g % 1 ? g.toFixed(1) : String(Math.round(g)));

/** Calories and macros for one serving, at the top of the recipe. */
function nutritionHTML(r) {
  const n = r.nutrition, ai = state.ai;
  const working = ai.id === r.id && ai.kind === 'nutrition';
  if (!n) return ''; // the Claude section below shows the progress
  const per = perServing(n), stale = nutritionStale(r), open = state.detail.breakdown;
  const cells = [['Calories', per.calories, 'kcal'], ['Protein', per.protein, 'g'], ['Carbs', per.carbs, 'g'], ['Fat', per.fat, 'g']];
  const total = (k) => n.items.reduce((t, it) => t + it[k], 0);
  return `<section class="macros" aria-label="Nutrition per serving">
    <div class="macro-grid">${cells.map(([name, v, unit]) => `<div class="macro"><b>${fmtG(v)}<small>${unit}</small></b><span>${name}</span></div>`).join('')}</div>
    <button class="macro-foot" data-action="macro-details" aria-expanded="${open}">
      <span>Per serving · serves ${n.servings} · estimated by Claude</span><span class="chev ${open ? 'open' : ''}">${icon('down', 14, 2.4)}</span></button>
    ${stale ? `<div class="macro-stale">${working ? '<span class="spinner"></span> Recalculating…' : `The ingredients changed since this estimate.${hasClaude() ? ` <button class="mini-btn" data-action="ai-nutrition" data-id="${r.id}" ${ai.kind ? 'disabled' : ''}>Recalculate</button>` : ''}`}</div>` : ''}
    ${open ? `<div class="breakdown">
      ${n.servingNote ? `<p>${esc(n.servingNote)}</p>` : ''}
      <table><thead><tr><th>Whole recipe</th><th>kcal</th><th>P</th><th>C</th><th>F</th></tr></thead><tbody>
      ${n.items.map((it) => `<tr><td>${esc(it.ingredient)}${it.grams ? ` <i>${Math.round(it.grams)} g</i>` : ''}</td><td>${Math.round(it.calories)}</td><td>${fmtG(it.protein)}</td><td>${fmtG(it.carbs)}</td><td>${fmtG(it.fat)}</td></tr>`).join('')}
      <tr class="sum"><td>Total ÷ ${n.servings}</td><td>${Math.round(total('calories'))}</td><td>${fmtG(total('protein'))}</td><td>${fmtG(total('carbs'))}</td><td>${fmtG(total('fat'))}</td></tr>
      </tbody></table>
      <p>Estimated from standard food values for these amounts, so treat it as a guide, not a label.</p>
    </div>` : ''}
  </section>`;
}

const AI_TASKS = {
  tidy: { icon: 'wand', title: 'Tidy up & break down', sub: 'Fixes the formatting and splits the method into swipe-sized steps with quantities. You check it before anything is saved.', busy: 'Claude is tidying this recipe…' },
  nutrition: { icon: 'flame', title: 'Calories & macros per serving', sub: 'Calories, protein, carbs and fat for one serving, worked out ingredient by ingredient.', busy: 'Claude is working out the nutrition…' },
};

/** The Claude section on a recipe: tidy it up, or work out the nutrition. */
function claudeCardHTML(r) {
  const head = `<div class="claude-head">${icon('sparkles', 16)} <b>Claude</b></div>`;
  if (!hasClaude()) {
    return `<div class="card claude-card">${head}<p class="muted small claude-off">Add your Claude API key in <a href="#/settings">Settings</a> to tidy up recipes and see calories and macros per serving.</p></div>`;
  }
  const ai = state.ai;
  const row = (kind) => {
    const t = AI_TASKS[kind];
    const title = kind === 'nutrition' && r.nutrition ? 'Recalculate calories & macros' : t.title;
    if (ai.id === r.id && ai.kind === kind) {
      return `<div class="claude-row busy"><span class="spinner"></span><span><b>${t.busy}</b><small>Usually 10–40 seconds.</small></span><button class="mini-btn" data-action="ai-stop">Stop</button></div>`;
    }
    return `<button class="claude-row" data-action="ai-${kind}" data-id="${r.id}" ${ai.kind ? 'disabled' : ''}>
      <span class="claude-ic">${icon(t.icon, 18)}</span><span><b>${title}</b><small>${t.sub}</small></span><span class="arrow">${icon('arrow', 14, 2.4)}</span></button>`;
  };
  const err = ai.error?.id === r.id ? `<div class="note warn"><b>Couldn't do that</b>${esc(ai.error.message)}${ai.error.kind === 'key' ? ' <a href="#/settings">Open Settings</a>' : ''}</div>` : '';
  return `<div class="card claude-card">${head}${row('tidy')}${row('nutrition')}${err}</div>`;
}

/** Runs one Claude task on a saved recipe. Tidy opens the editor to review; nutrition saves straight away. */
async function runRecipeAI(r, kind) {
  if (!r || state.ai.kind) return;
  const ai = state.ai = { id: r.id, kind, controller: new AbortController(), error: null };
  const here = () => route().name === 'r' && route().id === r.id;
  const idle = (error = null) => { state.ai = { id: null, kind: null, controller: null, error }; };
  render();
  const opts = { apiKey: settings.claudeKey.trim(), model: settings.claudeModel, recipe: r, signal: ai.controller.signal };
  try {
    if (kind === 'nutrition') {
      const n = await nutritionWithClaude(opts);
      if (ai.controller.signal.aborted) { idle(); if (here()) render(); return; }
      const rec = byId(r.id);
      if (rec) { rec.nutrition = n; await saveRecipe(rec); prepareAhead(rec); }
      idle(); state.detail.breakdown = false;
      if (here()) { render(); flash('Nutrition added'); }
      return;
    }
    const payload = await tidyWithClaude(opts);
    idle();
    if (ai.controller.signal.aborted || !here()) { if (here()) render(); return; }
    const old = draftFromRecipe(byId(r.id) || r);
    const d = importPayload(payload, settings);
    // Claude only saw the text: keep the photo and link, and anything it left blank.
    Object.assign(d, { sourceURL: old.sourceURL, imageURL: old.imageURL, imageData: old.imageData, imageCredit: old.imageCredit });
    for (const k of ['summary', 'yieldText', 'cuisine', 'prepMinutes', 'cookMinutes']) if (!d[k]) d[k] = old[k];
    d.tags = mergeTags(old.tags, d.tags).slice(0, 6);
    d.nutrition ||= old.nutrition;
    state.edit = { mode: 'existing', id: r.id, draft: d, noteTitle: 'Tidied by Claude', note: 'Check the ingredients and steps, then tap Save. Nothing changes until you do; Cancel keeps the recipe as it was.' };
    resetFinder();
    go(`#/edit/${encodeURIComponent(r.id)}`);
  } catch (err) {
    const stopped = err.kind === 'aborted' || ai.controller.signal.aborted;
    idle(stopped ? null : { id: r.id, kind: err.kind, message: err.message });
    if (here()) { render(); if (!stopped) flash("Claude couldn't do that: details in the Claude section"); }
  }
}

function onScroll() {
  const bar = $('#floatbar');
  if (bar) bar.classList.toggle('solid', window.scrollY > 300);
}

// ───────────────────────── HomeView launcher ─────────────────────────

const BUSY = new Set(['preparing', 'uploading', 'waiting']);
const isBusy = (r) => state.launch?.id === r.id && BUSY.has(state.launch.phase);

/**
 * How we open the live page. In a Home Screen web app, an https link with target=_blank opens
 * in an in-app Safari sheet, which can't do Handoff. The undocumented x-safari-https:// scheme
 * (works on iOS 17+) opens the real Safari app instead. Both need a tap, so the toast shows a button.
 */
function safariLink(url) {
  if (settings.forceSafari && isStandalone() && isIOS()) return { href: 'x-safari-' + url, target: '_self' };
  return { href: url, target: '_blank' };
}

/**
 * The photo for the published page. A photo saved in the app is uploaded. A photo that lives on
 * another site usually can't be downloaded by a web app (the site has to allow it, and most
 * don't), even though the app can show it. Then the page shows it straight from that site
 * (`photoURL`), with the artwork uploaded as a stand-in in case that site refuses.
 */
async function heroFor(r) {
  if (r.imageData?.startsWith('data:')) {
    const b64 = r.imageData.split(',')[1];
    return { bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), photoURL: null };
  }
  if (r.imageURL) {
    // 1. Straight from the site (works when the site allows it).
    // 2. Through wsrv.nl, a free public image service that fetches the photo and lets web apps
    //    read it. Only the photo's address is sent.
    const src = r.imageURL.replace(/^http:\/\//i, 'https://');
    const tries = [src, `https://wsrv.nl/?url=${encodeURIComponent(src)}&w=1600&h=1600&fit=inside&we&output=jpg&q=82`];
    for (const url of tries) {
      try {
        const resp = await fetch(url, { mode: 'cors' });
        if (resp.ok && /^image\//.test(resp.headers.get('content-type') || '')) return { bytes: await resizeToJPEG(await resp.blob()), photoURL: null };
      } catch { /* blocked: try the next way */ }
    }
  }
  // 3. Link to it from the page, with the artwork as a stand-in.
  return { bytes: await artJPEG(r.title || 'Recipe'), photoURL: r.imageURL ? r.imageURL.replace(/^http:\/\//i, 'https://') : null };
}

/** The recipe as it's being cooked: at the servings chosen on its page. */
function forCooking(r) {
  const d = state.detail;
  return d.id === r.id && d.servings ? scaledRecipe(r, d.servings) : r;
}

/**
 * Publishes `page` (the recipe, or a copy at other servings) and records the publish state on the
 * saved recipe `r` only, so a scaled copy never overwrites the recipe's own amounts.
 */
async function publishFor(r, page, onPhase = () => {}) {
  const hero = await heroFor(r);
  return publishRecipe({
    recipe: page, settings, heroJPEG: hero.bytes, photoURL: hero.photoURL, onPhase,
    save: async (p) => {
      // Onto the recipe as it is saved now (it may have been edited while this was uploading).
      const cur = byId(r.id);
      if (!cur) return; // deleted meanwhile
      Object.assign(cur, { publishedURL: p.publishedURL, publishedHash: p.publishedHash, publishedImageHash: p.publishedImageHash });
      await saveRecipe(cur);
    },
  });
}

/**
 * GitHub Pages takes 30–60 seconds to put a new page live, whatever we do. So when a recipe is
 * saved (or first opened), its page is published quietly in the background, and Cook on HomeView
 * finds it already live. Off in Settings → Cooking → Get pages ready in advance.
 */
const preparing = new Map(); // recipe id → promise
const prepareAgain = new Set(); // saved again while uploading: publish the newer version after
function prepareAhead(r, { onlyIfNew = false } = {}) {
  if (!r || !settings.prepareAhead || !isConfigured(settings) || !navigator.onLine) return;
  if (onlyIfNew && r.publishedHash) return;
  if (preparing.has(r.id)) { if (!onlyIfNew) prepareAgain.add(r.id); return; }
  const job = (async () => {
    try { await publishFor(r, { ...r }); } catch { /* Cook on HomeView will try again and show the error */ }
    finally {
      preparing.delete(r.id);
      if (prepareAgain.delete(r.id)) prepareAhead(byId(r.id));
    }
  })();
  preparing.set(r.id, job);
}

async function sendToHomeView(r) {
  if (!isConfigured(settings)) return openSetupSheet();
  if (state.launch && BUSY.has(state.launch.phase)) return;
  clearTimeout(toastTimer);
  const setPhase = (phase, extra = {}) => { state.launch = { id: r.id, phase, ...extra }; refreshDetailButtons(); renderToast(); };
  try {
    setPhase('preparing');
    if (preparing.has(r.id)) {
      // Already on its way up: wait for that instead of uploading twice.
      const t0 = Date.now();
      const tick = setInterval(() => setPhase('waiting', { seconds: Math.floor((Date.now() - t0) / 1000) }), 1000);
      try { await preparing.get(r.id); } finally { clearInterval(tick); }
    }
    const liveURL = await publishFor(r, forCooking(r), (phase, extra) => setPhase(phase, extra));
    setPhase('ready', { liveURL });
  } catch (err) {
    setPhase('failed', { error: err.message || String(err) });
  }
}

function refreshDetailButtons() {
  const r = route();
  if (r.name === 'r') {
    const rec = byId(r.id);
    const busy = rec && isBusy(rec);
    document.querySelectorAll('[data-action="homeview"]').forEach((b) => { b.disabled = !!busy; });
  }
}

let toastTimer;
function renderToast() {
  const host = $('#toast-host');
  const L = state.launch;
  if (!L) { host.innerHTML = ''; return; }
  const r = byId(L.id);
  const titles = {
    preparing: ['Preparing the page', 'Recipe card + JSON-LD for Start Cooking'],
    uploading: ['Publishing', 'Uploading to GitHub Pages'],
    waiting: [`Going live… ${L.seconds ?? 0}s`, 'GitHub Pages usually takes 30–60 seconds'],
    ready: ['Page is live', 'Open it in Safari, then hand it off or AirDrop it to HomeView and tap Start Cooking'],
    failed: ["Couldn't send to HomeView", L.error || ''],
  };
  const [title, detail] = titles[L.phase] || ['', ''];
  const iconHTML = L.phase === 'ready' ? `<span class="ok-icon">${icon('check', 28, 2.6)}</span>`
    : L.phase === 'failed' ? `<span class="err-icon">${icon('warn', 26, 2)}</span>` : '<span class="spinner"></span>';
  let actions = '';
  if (L.phase === 'ready') {
    const link = safariLink(L.liveURL);
    actions = `<div class="toast-actions">
      <a class="btn-accent" href="${esc(link.href)}" target="${link.target}" rel="noopener" data-action="opened">${icon('compass', 18)} Open in Safari</a>
      ${navigator.share ? `<button class="btn-quiet" data-action="share-page">${icon('share', 18)} AirDrop…</button>` : `<button class="btn-quiet" data-action="copy-page">${icon('link', 18)} Copy link</button>`}
    </div>
    ${link.target === '_self' ? `<a class="toast-alt" href="${esc(L.liveURL)}" target="_blank" rel="noopener">Safari didn't open? Open the page here instead</a>` : ''}`;
  } else if (L.phase === 'failed') {
    actions = `<div class="toast-actions"><button class="btn-quiet" data-action="retry">Retry</button>${!isConfigured(settings) ? '<a class="btn-quiet" href="#/settings">Settings</a>' : ''}</div>`;
  }
  const stay = host.querySelector('.toast') ? ' stay' : ''; // only animate in the first time
  host.innerHTML = `<div class="toast${stay}" role="status" aria-live="polite">
    <div class="toast-head">${iconHTML}<div><b>${esc(title)}</b><span>${esc(detail)}</span>${r && L.phase === 'ready' ? `<span>${esc(r.title)}</span>` : ''}</div>
    ${BUSY.has(L.phase) ? '' : `<button class="x" data-action="dismiss-toast" aria-label="Close">${icon('x', 14, 2.6)}</button>`}</div>
    ${actions}</div>`;
}

function openSetupSheet() {
  openSheet(`<div class="lead-icon">${homeViewGlyph(34)}</div>
    <h3>One-time setup</h3>
    <p class="sub">Safari on HomeView needs a public web page with the recipe's data. Connect your free GitHub Pages repo once in Settings and the HomeView button does the rest.</p>
    <div class="actions"><a class="btn-accent" href="#/settings" data-action="close-sheet">Open Settings</a><button class="btn-quiet wide" data-action="close-sheet">Not now</button></div>`);
}

// ───────────────────────── Add recipe ─────────────────────────

function addView() {
  const t = state.addText;
  const kind = !t.trim() ? '' : looksLikePayload(t) ? 'Recipe data' : linkIn(t) && t.trim().length < 400 ? 'Link' : 'Text';
  const ai = hasClaude(), busy = state.claude.busy;
  return `<div class="page">
    <div class="topbar"><div class="side"><a class="link-btn" href="#/">Cancel</a></div><div class="title">Add Recipe</div><div class="side right"></div></div>
    <h1 class="display small">${ai ? 'Paste a recipe link, or the recipe itself.' : "Paste the recipe itself — however it's written."}</h1>
    <textarea id="add-text" class="paste-box" ${busy ? 'disabled' : ''} placeholder="Grandma's dal&#10;2 cups red lentils&#10;1 onion, chopped&#10;…&#10;Fry the onion for 8 minutes…">${esc(t)}</textarea>
    <div class="row-actions">
      <button class="btn-quiet" data-action="paste">${icon('clip', 18)} Paste</button>
      ${t ? `<button class="btn-quiet" data-action="clear-add">${icon('x', 16)} Clear</button>` : ''}
      <span class="spacer"></span>
      ${kind ? `<span class="pill">${icon(kind === 'Link' ? 'link' : kind === 'Text' ? 'text' : 'sparkles', 13, 2.2)}${kind}</span>` : ''}
    </div>
    <div id="add-msg">${busy ? claudeProgressHTML() : ''}</div>
    <div class="card tips">${ai ? `
      <div>${icon('sparkles', 18)}<span><b>Claude is on.</b> Paste a link from any recipe site, or text from anywhere (notes, captions, a message). Claude reads it and fills in the steps with quantities, times, tags and a photo.</span></div>` : `
      <div>${icon('quote', 18)}<span><b>Text:</b> notes, captions or a typed recipe. Headings like “Ingredients” and “Method” help. Simple rules read it here, so check the result.</span></div>
      <div>${icon('sparkles', 18)}<span><b>Want to just paste a link?</b> Add a Claude key in <a href="#/settings">Settings</a>.</span></div>`}
      <div>${icon('seal', 18)}<span>You review everything before it's saved.</span></div>
    </div>
    <h2 class="section">Other ways to add</h2>
    <div class="form-group">
      <button class="add-line" data-action="write-it">${icon('pencil', 18)} Write It Myself</button>
      <button class="add-line" data-action="sample">${icon('flask', 18)} Add a Sample Recipe</button>
    </div>
    </div>
    <div class="bottom-bar"><button class="btn-accent" data-action="run-import" ${t.trim() && !busy ? '' : 'disabled'}>${icon(ai ? 'sparkles' : 'wand', 18)} ${ai ? 'Import with Claude' : 'Import Recipe'}</button></div>`;
}

const CLAUDE_PHASES = {
  fetching: ['Claude is opening the page…', 'Usually 15–40 seconds.'],
  reading: ['Claude is reading the recipe…', 'Usually 10–30 seconds.'],
  opening: ['Opening the page another way…', 'Claude couldn’t open it directly, so Simmer is fetching it.'],
  done: ['Almost there…', ''],
};
function claudeProgressHTML() {
  const [head, sub] = CLAUDE_PHASES[state.claude.phase] || CLAUDE_PHASES.reading;
  return `<div class="card busy-line"><span class="spinner"></span><span><b>${head}</b>${sub ? `<small>${sub}</small>` : ''}</span>
    <button class="mini-btn" data-action="claude-cancel">Stop</button></div>`;
}

async function runWithClaude({ url = '', text = '' }) {
  const c = state.claude;
  c.busy = true; c.phase = url ? 'fetching' : 'reading'; c.controller = new AbortController();
  render();
  const paint = () => { const m = $('#add-msg'); if (m && c.busy) m.innerHTML = claudeProgressHTML(); };
  try {
    const payload = await importWithClaude({
      apiKey: settings.claudeKey.trim(), model: settings.claudeModel, url, text,
      signal: c.controller.signal, onPhase: (p) => { c.phase = p; paint(); },
    });
    c.busy = false;
    if (c.controller.signal.aborted) { if (route().name === 'add') render(); return; } // they tapped Stop
    if (route().name !== 'add') return; // they left the screen
    const draft = await addVideoPhoto(importPayload(payload, settings), text || url);
    if (route().name !== 'add') return;
    startReview(draft);
  } catch (err) {
    c.busy = false;
    if (route().name !== 'add') return;
    render();
    if (err.kind === 'aborted') return;
    // Text can still be read by the simple rules; a link can't.
    const fallback = text ? importText(text, settings) : null;
    if (fallback && (fallback.ingredients.length || fallback.steps.length)) {
      await addVideoPhoto(fallback, text);
      if (route().name !== 'add') return;
      startReview(fallback, { note: `${err.message} Simmer read it with its simple rules instead, so check it carefully.` });
      return;
    }
    $('#add-msg').innerHTML = `<div class="note warn"><b>Couldn't import that</b>${esc(err.message)}${err.kind === 'key' ? ' <a href="#/settings">Open Settings</a>' : ''}</div>`;
  }
}

function runImport(text) {
  const msg = $('#add-msg');
  const t = text.trim();
  if (!t || state.claude.busy) return;
  try {
    if (looksLikePayload(t)) {
      startReview(importPayload(t, settings), { fromPayload: true });
      return;
    }
    const link = linkIn(t);
    const linkOnly = link && t.length < 400 && t.replace(link, '').trim().length < 40;
    if (hasClaude()) { runWithClaude(linkOnly ? { url: link } : { text: t }); return; }
    if (linkOnly) {
      msg.innerHTML = `<div class="note warn"><b>Links can't be read inside the app</b>Web pages don't let other sites read them. Add a Claude key in <a href="#/settings">Settings</a> and links just work. Or copy the recipe text from the page and paste it here.</div>`;
      return;
    }
    const d = importText(t, settings);
    if (!d.ingredients.length && !d.steps.length && !d.title) throw new Error("Couldn't find a recipe in that text.");
    addVideoPhoto(d, t).then(() => { if (route().name === 'add') startReview(d); });
  } catch (err) {
    msg.innerHTML = `<div class="note warn"><b>Couldn't import that</b>${esc(err.message)}</div>`;
  }
}

function startReview(draft, extra = {}) {
  state.edit = { mode: 'new', id: null, draft, ...extra };
  resetFinder();
  go('#/review');
  // A recipe that came without a photo: start looking straight away (only its title is sent).
  if (!draft.imageData && !draft.imageURL && draft.title.trim()) searchPhotos({ auto: true });
  // A photo link that won't load (some sites block it): drop it and look for one instead.
  else if (draft.imageURL && !draft.imageData) {
    const probe = new Image();
    probe.onerror = () => {
      if (state.edit?.draft !== draft) return;
      syncLinesFromDOM();
      draft.imageURL = null;
      if (draft.title.trim()) searchPhotos({ auto: true }); else if (route().name === 'review') render();
    };
    probe.src = draft.imageURL;
  }
}

// ───────────────────────── Edit / review ─────────────────────────

function editView({ name, id }) {
  if (name === 'edit') {
    const r = byId(id);
    if (!r) return '<div class="page"><div class="nothing"><strong>Recipe not found</strong></div></div>';
    if (!state.edit || state.edit.id !== r.id) {
      state.edit = { mode: 'existing', id: r.id, draft: draftFromRecipe(r) };
      resetFinder();
    }
  } else if (!state.edit || state.edit.mode !== 'new') {
    state.edit = { mode: 'new', id: null, draft: emptyDraft() };
  }
  const e = state.edit, d = e.draft;
  const src = PARSE_SOURCES[d.parsedBy] || PARSE_SOURCES.manual;
  const lineRows = (list, kind) => list.map((text, i) => `
    <div class="line-row">${kind === 'steps' ? `<span class="n">${i + 1}</span>` : ''}
      <textarea rows="1" data-autosize data-list="${kind}" data-index="${i}" placeholder="${kind === 'steps' ? 'Describe this step' : 'e.g. 2 tbsp olive oil'}">${esc(text)}</textarea>
      <span class="line-tools">
        <button data-action="line-move" data-list="${kind}" data-index="${i}" data-dir="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${icon('up', 16)}</button>
        <button data-action="line-move" data-list="${kind}" data-index="${i}" data-dir="1" aria-label="Move down" ${i === list.length - 1 ? 'disabled' : ''}>${icon('down', 16)}</button>
        <button data-action="line-delete" data-list="${kind}" data-index="${i}" aria-label="Delete">${icon('trash', 16)}</button>
      </span></div>`).join('');

  return `<div class="page">
    <div class="topbar">
      <div class="side"><button class="link-btn" data-action="cancel-edit">Cancel</button></div>
      <div class="title">${e.mode === 'new' ? 'Review Recipe' : 'Edit Recipe'}</div>
      <div class="side right"><button class="link-btn" data-action="save-edit" id="save-btn" ${d.title.trim() ? '' : 'disabled'}>Save</button></div>
    </div>
    ${e.note ? `<div class="note ${e.noteTitle ? 'ai' : 'warn'}"><b>${esc(e.noteTitle || 'Check this one')}</b>${esc(e.note)}</div>` : ''}
    <div class="edit-hero" id="edit-hero">${artwork({ title: d.title, imageData: d.imageData, imageURL: d.imageURL }, 720, 380)}
      <div class="bar"><span class="glass">${icon(src.icon, 13)} ${esc(src.label)}</span>
        <span>${d.imageData || d.imageURL ? `<button class="glass-round" data-action="remove-photo" aria-label="Remove photo">${icon('x', 16)}</button>` : ''}
        <label class="glass-round" aria-label="Choose photo">${icon('photo', 18)}<input type="file" accept="image/*" id="photo-input" class="sr-only"></label></span>
      </div>
    </div>
    ${photoFinderHTML(d)}

    <h2 class="section">Details</h2>
    <div class="form-group">
      <div class="field title"><input data-field="title" placeholder="Title" value="${esc(d.title)}" aria-label="Title"></div>
      <div class="field"><textarea rows="1" data-autosize data-field="summary" placeholder="One-line description" aria-label="Description">${esc(d.summary)}</textarea></div>
      <div class="field"><label>Makes</label><input data-field="yieldText" placeholder="e.g. 4 servings" value="${esc(d.yieldText)}"></div>
      <div class="field"><label>Cuisine</label><input data-field="cuisine" placeholder="e.g. Punjabi" value="${esc(d.cuisine)}"></div>
      <div class="field"><label>Tags</label><input data-field="tags" id="tags-input" placeholder="e.g. Indian, High Protein" value="${esc((d.tags || []).join(', '))}" autocomplete="off">
        <button class="mini-btn" data-action="tags-suggest" aria-label="Suggest tags">${icon('sparkles', 14)} Suggest</button></div>
      ${['prepMinutes', 'cookMinutes'].map((k) => `<div class="field"><label>${k === 'prepMinutes' ? 'Prep' : 'Cook'}</label>
        <span class="value" id="v-${k}">${d[k] ? formatMinutes(d[k]) : '–'}</span>
        <span class="stepper"><button data-action="step-min" data-key="${k}" data-delta="-5" aria-label="Less">−</button><button data-action="step-min" data-key="${k}" data-delta="5" aria-label="More">+</button></span></div>`).join('')}
    </div>

    <h2 class="section">Ingredients · ${d.ingredients.length}</h2>
    <div class="form-group">${lineRows(d.ingredients, 'ingredients')}
      <button class="add-line" data-action="line-add" data-list="ingredients">${icon('plus', 18, 2.4)} Add Ingredient</button></div>
    <p class="group-foot">One per line, with the quantity first.</p>

    <h2 class="section">Steps · ${d.steps.length}</h2>
    <div class="form-group">${lineRows(d.steps, 'steps')}
      <button class="add-line" data-action="line-add" data-list="steps">${icon('plus', 18, 2.4)} Add Step</button></div>
    <p class="group-foot">HomeView shows one step per screen. Write times like “simmer for 20 minutes” so they become tap-to-start timers, and put quantities in the step.</p>
    ${d.steps.length ? `<button class="btn-quiet wide gap-top" data-action="steps-regroup">${icon('wand', 18)} Regroup Steps for HomeView</button>` : ''}

    <h2 class="section">Source</h2>
    <div class="form-group"><div class="field"><input data-field="sourceURL" type="url" inputmode="url" autocapitalize="off" placeholder="Original link (optional)" value="${esc(d.sourceURL || '')}"></div></div>
  </div>`;
}

/**
 * Finding a photo. With a Claude key, Claude searches recipe sites for this dish and each page's
 * own photo is a choice (real photos of the real dish). Without one, Openverse's free photos
 * by title. A recipe that already has a photo can look for a better one.
 */
function photoFinderHTML(d) {
  const f = state.photoFinder;
  const has = !!(d.imageData || d.imageURL);
  if (has && !f.open) {
    return `<div class="photo-meta"><button class="mini-btn" data-action="photo-search" ${d.title.trim() ? '' : 'disabled'}>${icon('photo', 14)} Find a better photo</button></div>`;
  }
  return `<div id="photo-finder">${finderCardHTML(d)}</div>`;
}

/** A fresh, closed photo finder (stops a search still running for the last recipe). */
function resetFinder() {
  state.photoFinder.controller?.abort();
  state.photoFinder = { busy: false, results: null, error: null, picking: null, open: false };
}

function finderCardHTML(d) {
  const f = state.photoFinder;
  const has = !!(d.imageData || d.imageURL);
  const results = f.results || [];
  const head = `<div class="finder-head"><span>${icon('photo', 16)} <b>${has ? 'Other photos' : 'No photo yet'}</b></span>
    <button class="mini-btn" data-action="photo-search" ${f.busy || !d.title.trim() ? 'disabled' : ''}>${f.busy ? '<span class="spinner tiny"></span> Searching…' : f.done ? 'Search again' : 'Find one'}</button></div>`;
  let body = '';
  if (f.error) body = `<p class="muted small">${esc(f.error)}</p>`;
  else if (results.length) {
    body = `<div class="photo-strip">${results.map((p, i) => `<button class="photo-pick ${f.picking === i ? 'busy' : ''} ${f.chosen === p.id ? 'chosen' : ''}" data-action="photo-pick" data-index="${i}" aria-label="Use ${esc(p.title)}"><img src="${esc(p.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></button>`).join('')}</div>
      <p class="muted small">${f.web ? 'Photos of this dish from recipe sites. Tap one to use it.' : "Free-to-use photos found by the recipe's title. Tap one to use it."}</p>`;
  } else if (f.busy) {
    body = `<p class="muted small">${f.web ? 'Claude is looking on recipe sites for photos of this dish…' : 'Looking for photos…'}</p>`;
  } else if (f.done) {
    body = '<p class="muted small">No matching photos. Try a simpler title, or choose your own with the camera button.</p>';
  } else {
    body = `<p class="muted small">${hasClaude() ? 'Claude can find real photos of this dish on recipe sites' : 'Simmer can look for a free-to-use photo by the recipe\'s title'}, or you can choose your own.</p>`;
  }
  return `<div class="card finder">${head}${body}</div>`;
}

/** Repaints the finder (and the photo above it) without re-rendering the form being typed in. */
function paintFinder() {
  const d = state.edit?.draft;
  if (!d || !['review', 'edit'].includes(route().name)) return;
  const box = $('#photo-finder');
  if (box) box.innerHTML = finderCardHTML(d); else { syncLinesFromDOM(); render(); }
}

async function searchPhotos({ auto = false } = {}) {
  const d = state.edit?.draft;
  if (!d?.title.trim()) return;
  state.photoFinder.controller?.abort();
  const f = state.photoFinder = { busy: true, results: [], error: null, picking: null, done: false, open: true, web: hasClaude(), controller: new AbortController() };
  const current = () => state.edit?.draft === d && state.photoFinder === f;
  syncLinesFromDOM(); render();
  const openverse = async () => { f.web = false; f.results = await findPhotos(d.title); };
  try {
    if (f.web) {
      await webPhotosWithClaude({
        apiKey: settings.claudeKey.trim(), title: d.title.trim(), cuisine: d.cuisine, signal: f.controller.signal,
        onPhoto: (p) => {
          if (!current()) return;
          f.results.push(p);
          // A new recipe with no photo: use the first real one straight away (others stay as choices).
          if (auto && f.results.length === 1 && !d.imageData && !d.imageURL) pickPhoto(0, { quiet: true });
          else paintFinder();
        },
      });
      if (current() && !f.results.length) await openverse();
    } else await openverse();
  } catch (err) {
    if (!current() || err.kind === 'aborted' || f.controller.signal.aborted) return;
    try { if (!f.results.length) await openverse(); } catch { f.error = "Couldn't reach the photo search. Check your connection, or choose your own photo."; }
  }
  if (!current()) return;
  f.busy = false; f.done = true;
  paintFinder();
}

/** Uses result i as the recipe's photo: downloaded, resized and kept with the recipe. */
async function pickPhoto(i, { quiet = false } = {}) {
  const f = state.photoFinder, photo = f.results?.[i], d = state.edit?.draft;
  if (!photo || !d || f.picking != null) return;
  f.picking = i; paintFinder();
  try {
    const data = bytesToDataURL(await resizeToJPEG(await photoBlob(photo)));
    if (state.edit?.draft !== d) return;
    syncLinesFromDOM();
    Object.assign(d, { imageData: data, imageURL: null, imageCredit: photo.credit });
    f.chosen = photo.id;
    if (!quiet) flash('Photo added');
  } catch (err) { if (!quiet) flash(err.message); }
  f.picking = null;
  if (state.edit?.draft === d && ['review', 'edit'].includes(route().name)) render();
}

/**
 * A photo for a saved recipe that has none, found without anyone waiting: on the recipe in the
 * box, on its card and on its HomeView page (republished with the photo). With a Claude key the
 * photo comes from recipe sites; otherwise (or if that finds nothing) from Openverse's free
 * photos. Each recipe is tried once, so a dish with no photo anywhere isn't searched for every
 * time it's opened. `choices` are photos already found while the recipe was being reviewed.
 */
const photoJobs = new Set();
async function photoInBackground(id, { choices = [] } = {}) {
  const r0 = byId(id);
  if (!r0 || r0.imageData || r0.imageURL || r0.photoTried || photoJobs.has(id) || !r0.title.trim() || !navigator.onLine) return;
  photoJobs.add(id);
  try {
    const sources = [
      async () => choices,
      async () => (hasClaude() ? webPhotosWithClaude({ apiKey: settings.claudeKey.trim(), title: r0.title.trim(), cuisine: r0.cuisine }) : []),
      async () => findPhotos(r0.title),
    ];
    let data = null, chosen = null;
    for (const source of sources) {
      let photos = [];
      try { photos = await source(); } catch { /* try the next source */ }
      for (const p of photos.slice(0, 5)) {
        try { data = bytesToDataURL(await resizeToJPEG(await photoBlob(p))); chosen = p; break; } catch { /* next photo */ }
      }
      if (data) break;
    }
    const r = byId(id);
    if (!r || r.imageData || r.imageURL) return; // deleted, or given a photo meanwhile
    Object.assign(r, data ? { imageData: data, imageURL: null, imageCredit: chosen.credit || null } : {}, { photoTried: true });
    await saveRecipe(r);
    if (data) {
      prepareAhead(r);
      if (['home', 'r', 'plan', 'basil'].includes(route().name) && !$('#sheet-host').firstChild) render();
    }
  } finally { photoJobs.delete(id); }
}

/** At launch: any recipe still without a photo gets one, a few at a time. */
async function fillMissingPhotos() {
  for (const r of state.recipes.filter((x) => !x.imageData && !x.imageURL && !x.photoTried).slice(0, 8)) await photoInBackground(r.id);
}

function syncLinesFromDOM() {
  const d = state.edit?.draft;
  if (!d) return;
  document.querySelectorAll('textarea[data-list]').forEach((t) => { d[t.dataset.list][+t.dataset.index] = t.value; });
}

async function saveEdit() {
  syncLinesFromDOM();
  const e = state.edit;
  if (!e.draft.title.trim()) return;
  const found = state.photoFinder.results || [];
  resetFinder();
  let r;
  if (e.mode === 'new') r = applyDraft(newRecipe(), e.draft);
  else r = applyDraft(structuredClone(byId(e.id)), e.draft);
  const noPhoto = !r.imageData && !r.imageURL;
  // Saved before the photo search finished: it carries on for the saved recipe. A photo removed on
  // purpose while editing stays removed.
  if (noPhoto && e.mode !== 'new') r.photoTried = true;
  await saveRecipe(r);
  prepareAhead(r);
  if (noPhoto && e.mode === 'new') photoInBackground(r.id, { choices: found });
  state.edit = null;
  state.addText = '';
  if (e.mode === 'new') { history.replaceState(null, '', '#/'); go(`#/r/${encodeURIComponent(r.id)}`); }
  else history.back();
}

// ───────────────────────── Plan ─────────────────────────

function planView() {
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; });
  const sorted = [...state.recipes].sort((a, b) => a.title.localeCompare(b.title));
  return `<div class="page">
    <p class="eyebrow">The week ahead</p>
    <h1 class="display">Meal plan</h1>
    ${hasClaude() && state.recipes.length ? `<button class="ask-banner" data-action="ask-basil" data-prompt="Plan my dinners for the next few days from my recipes, and put them on my meal plan.">
      <span class="avatar">${icon('leaf', 20)}</span><span><b>Let ${ASSISTANT} plan it</b><small>Picks from your recipes and fills in the week</small></span>${icon('arrow', 16, 2.2)}</button>` : ''}
    ${days.map((day, i) => {
      const key = todayKey(day);
      const planned = sorted.filter((r) => r.plannedFor === key);
      return `<div class="day">
        <div class="day-badge ${i === 0 ? 'today' : ''}"><small>${day.toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase()}</small><b>${day.getDate()}</b></div>
        <div class="day-items">
          ${planned.map((r) => `<div class="card plan-item">
            <span class="mini">${artwork(r, 88, 88)}</span>
            <a class="txt" href="#/r/${encodeURIComponent(r.id)}"><b>${esc(r.title)}</b><span>${esc(metaLine(r))}</span></a>
            <button class="x" data-action="unplan" data-id="${r.id}" aria-label="Remove from plan">${icon('x', 15, 2.2)}</button></div>`).join('')}
          <button class="plan-add ${planned.length ? '' : 'empty-day'}" data-action="plan-pick" data-day="${key}" ${state.recipes.length ? '' : 'disabled'}>${icon('plus', 16, 2.2)} ${planned.length ? 'Add another' : 'Nothing planned'}</button>
        </div></div>`;
    }).join('')}
  </div>`;
}

function openPlanSheet(r) {
  openSheet(`<h3>Plan ${esc(r.title)}</h3><p class="sub">Pick a day to cook it.</p>
    <input type="date" class="date-input" id="plan-date" min="${todayKey()}" value="${r.plannedFor || todayKey()}">
    <div class="actions"><button class="btn-accent" data-action="plan-save" data-id="${r.id}">Plan</button>
    ${r.plannedFor ? `<button class="btn-quiet wide danger" data-action="unplan" data-id="${r.id}">Remove from Plan</button>` : ''}
    <button class="btn-quiet wide" data-action="close-sheet">Cancel</button></div>`);
}

// ───────────────────────── Shopping ─────────────────────────

function shopView() {
  const items = [...state.shopping].sort((a, b) => a.createdAt - b.createdAt);
  const sources = [...new Set(items.map((i) => i.source))];
  return `<div class="page">
    <div class="head-row"><div><p class="eyebrow">For the market</p><h1 class="display">Shopping</h1></div>
      <div class="tools">
        <button class="icon-btn" data-action="share-list" aria-label="Share list" ${items.some((i) => !i.isDone) ? '' : 'disabled'}>${icon('share', 18)}</button>
        <button class="icon-btn" data-action="list-menu" aria-label="More" ${items.length ? '' : 'disabled'}>${icon('more')}</button></div></div>
    <div class="form-group gap-top"><form class="add-item" data-form="add-item">${icon('plus', 20, 2.4)}<input id="new-item" placeholder="Add an item" enterkeyhint="done" autocomplete="off"></form></div>
    ${!items.length ? '<div class="nothing"><strong>Your list is empty</strong>Add a recipe\'s ingredients from its page, or type items above.</div>' : ''}
    ${sources.map((s) => `<h2 class="section">${esc(s || 'Extras')}</h2>
      <ul class="rows card">${items.filter((i) => i.source === s).map((i) => `<li><div class="shop-row">
        <button class="row-btn ${i.isDone ? 'done' : ''}" data-action="shop-toggle" data-id="${i.id}" aria-pressed="${i.isDone}"><span class="check">${i.isDone ? icon('check', 14, 3) : ''}</span><span class="line-text">${ingredientText(i.text)}</span></button>
        <button class="x" data-action="shop-delete" data-id="${i.id}" aria-label="Delete">${icon('x', 15, 2.2)}</button></div></li>`).join('')}</ul>`).join('')}
  </div>`;
}

/** What's left to buy, one item per line (the form Reminders and Notes turn into a list). */
const shoppingText = () => state.shopping.filter((i) => !i.isDone).sort((a, b) => a.createdAt - b.createdAt).map((i) => i.text).join('\n');

function remindersHelp() {
  openSheet(`<h3>Send your list to Reminders</h3>
    <p class="sub">Two ways, both keep each item as its own reminder.</p>
    <div class="form-group gap-top">
      <div class="howto"><span class="n">A</span><span><b>Quickest:</b> tap <b>Copy List</b>, open a list in Reminders and paste. Each line becomes a reminder.</span></div>
      <div class="howto"><span class="n">B</span><span><b>One tap, every time:</b> in the Shortcuts app, make a shortcut called <b>Simmer Shopping</b> with these actions: <b>Split Text</b> (Shortcut Input, by New Lines) → <b>Repeat with Each</b> → <b>Add New Reminder</b> (Repeat Item, to your shopping list). Then type its name in Settings → Shopping list.</span></div>
    </div>
    <p class="group-foot">For Siri: in the shortcut’s details, set “If there’s no input” to <b>Get Clipboard</b>. Then tap Copy List and say “Hey Siri, Simmer Shopping”.</p>
    <div class="actions"><button class="btn-accent" data-action="copy-list">Copy List</button><button class="btn-quiet wide" data-action="close-sheet">Close</button></div>`);
}

let lastStamp = 0;
/** Strictly increasing, so items added in one go keep their order. */
function stamp() { lastStamp = Math.max(Date.now(), lastStamp + 1); return lastStamp; }

function newShopItem(text, source = '') {
  return { id: crypto.randomUUID ? crypto.randomUUID() : 's' + stamp() + Math.random().toString(36).slice(2), text, source, isDone: false, createdAt: stamp() };
}

// ───────────────────────── Settings ─────────────────────────


function settingsView() {
  const s = settings;
  const base = isConfigured(s) ? siteBase(s) : 'https://you.github.io/recipes/';
  const fieldIn = (key, label, ph, type = 'text') => `<div class="field"><label>${label}</label><input data-setting="${key}" type="${type}" placeholder="${ph}" value="${esc(s[key])}" autocapitalize="off" autocomplete="off" spellcheck="false"></div>`;
  return `<div class="page">
    <div class="topbar"><a class="icon-btn" href="#/" aria-label="Back">${icon('back')}</a></div>
    <h1 class="display gap-top">Settings</h1>

    <h2 class="section">Publishing</h2>
    <div class="form-group">
      ${fieldIn('owner', 'User', 'GitHub user name')}
      ${fieldIn('repo', 'Repo', 'e.g. recipes')}
      ${fieldIn('branch', 'Branch', 'main')}
      ${fieldIn('token', 'Token', 'Fine-grained token', 'password')}
      ${fieldIn('customBase', 'Domain', 'Custom domain (optional)')}
      <button class="add-line" data-action="connect" ${state.checking || !isConfigured(s) ? 'disabled' : ''}>${state.checking ? '<span class="spinner tiny"></span> Connecting…' : `${icon('link', 18)} Connect &amp; Set Up Pages`}</button>
      ${state.setupLog.length || state.setupError ? `<div class="log">${state.setupLog.map((l) => `<div>${esc(l)}</div>`).join('')}${state.setupError ? `<div class="err">${esc(state.setupError)}</div>` : ''}</div>` : ''}
    </div>
    <p class="group-foot">HomeView loads the recipe page itself, so it must be at a public HTTPS address. Simmer uses the same GitHub Pages repo this app lives in. Make a fine-grained token for only that repo with <b>Contents</b> and <b>Pages</b>: read &amp; write. The token stays on this iPhone, in this app. Pages go to ${esc(base)}r/&lt;random&gt;/ – unlisted and no-index, but anyone with the link (or browsing the public repo) can read them.</p>

    <h2 class="section">Claude</h2>
    <div class="form-group">
      ${fieldIn('claudeKey', 'API key', 'sk-ant-…', 'password')}
      <div class="field"><label>Model</label><span class="seg-mini">${Object.entries(CLAUDE_MODELS).map(([k, m]) => `<button class="${s.claudeModel === k ? 'on' : ''}" data-action="claude-model" data-model="${k}">${m.label}</button>`).join('')}</span></div>
      <div class="field"><span class="muted small">${esc(CLAUDE_MODELS[s.claudeModel].note)}</span></div>
      <button class="add-line" data-action="claude-check" ${hasClaude() && state.claude.keyCheck !== 'checking' ? '' : 'disabled'}>${state.claude.keyCheck === 'checking' ? '<span class="spinner tiny"></span> Checking…' : `${icon('check', 18)} Check Key`}</button>
      ${state.claude.keyCheck && state.claude.keyCheck !== 'checking' ? `<div class="log">${state.claude.keyCheck.ok ? `<div>✓ Key works · ${esc(state.claude.keyCheck.text)}</div>` : `<div class="err">${esc(state.claude.keyCheck.text)}</div>`}</div>` : ''}
    </div>
    <p class="group-foot">With a key, you can paste a recipe link (or any text) and Claude reads it, fills in steps with quantities, times, tags and a photo, and works out calories and macros per serving. It also powers ${ASSISTANT}, the assistant you chat with. Get a key at <b>console.anthropic.com</b> → API Keys (add some credit under Billing; you pay per use) and set a monthly limit there. The key stays in this app on this device and isn't in backups. Anthropic gets only what Claude needs: the link or text you paste, the recipe you ask about, a dish's name when it looks for a photo, and, when you chat with ${ASSISTANT}, your messages, your recipe names and what ${ASSISTANT} remembers about you.</p>

    <h2 class="section">${ASSISTANT}</h2>
    <div class="form-group">
      <label class="field"><span class="grow">Read replies aloud</span><input type="checkbox" class="toggle" data-setting-bool="speakReplies" ${s.speakReplies ? 'checked' : ''}></label>
      <button class="add-line" data-action="basil-memory">${icon('bulb', 18)} What ${ASSISTANT} remembers about you</button>
    </div>
    <p class="group-foot">${ASSISTANT} keeps short notes on what you tell it (what you eat, who you cook for, recipes you passed on) so its suggestions get better. The notes stay on this device, go into backups, and you can delete any of them.</p>

    <h2 class="section">Shopping list</h2>
    <div class="form-group">
      ${fieldIn('remindersShortcut', 'Shortcut', 'Shortcut name')}
      <button class="add-line" data-action="reminders-help">${icon('list', 18)} How to send your list to Reminders</button>
    </div>
    <p class="group-foot">A web app can't write to Reminders by itself. A one-off shortcut in the Shortcuts app does it for you; then Shopping → ••• → Send to Reminders adds every item in one tap.</p>

    <h2 class="section">Cooking</h2>
    <div class="form-group">
      <label class="field"><span class="grow">Put quantities into steps</span><input type="checkbox" class="toggle" data-setting-bool="quantitiesInSteps" ${s.quantitiesInSteps ? 'checked' : ''}></label>
      <label class="field"><span class="grow">Group steps for HomeView</span><input type="checkbox" class="toggle" data-setting-bool="splitSteps" ${s.splitSteps ? 'checked' : ''}></label>
      <label class="field"><span class="grow">Always open in Safari</span><input type="checkbox" class="toggle" data-setting-bool="forceSafari" ${s.forceSafari ? 'checked' : ''}></label>
      <label class="field"><span class="grow">Get pages ready in advance</span><input type="checkbox" class="toggle" data-setting-bool="prepareAhead" ${s.prepareAhead ? 'checked' : ''}></label>
    </div>
    <p class="group-foot">GitHub takes 30–60 seconds to put a new page live. With this on, Simmer publishes a recipe's page quietly when you save it (or first open it), so Cook on HomeView is ready in a second or two. That means every recipe you save or open gets an unlisted page on your GitHub site, not just the ones you cook.</p>
    <p class="group-foot">HomeView's Start Cooking shows one step per screen, so “Add 2 tbsp yogurt” beats “Add the yogurt”. Grouping splits a wall-of-text method into screen-sized steps and joins tiny ones (“Wait 5 minutes. Add the peas.”) so you aren't swiping for every small action. Only the Safari app can hand a recipe to HomeView, so Simmer opens pages there rather than in its own browser sheet.</p>

    <h2 class="section">On HomeView</h2>
    <div class="form-group">
      <div class="howto"><span class="n">1</span><span>Tap the HomeView button on a recipe. Simmer publishes its page, then shows <b>Open in Safari</b>.</span></div>
      <div class="howto"><span class="n">2</span><span>Keep Safari open near HomeView and accept the Handoff suggestion – or tap AirDrop and pick HomeView.</span></div>
      <div class="howto"><span class="n">3</span><span>On HomeView, tap Start Cooking. Tap times in a step to start timers.</span></div>
    </div>
    <p class="group-foot">Both devices need the same Apple Account, Wi-Fi, Bluetooth and Handoff on (Settings → General → AirPlay &amp; Continuity).</p>

    <h2 class="section">Backup</h2>
    <div class="form-group">
      <button class="add-line" data-action="export">${icon('download', 18)} Export Backup (JSON)</button>
      <label class="add-line">${icon('upload', 18)} Import Backup…<input type="file" accept="application/json,.json" id="backup-input" class="sr-only"></label>
    </div>
    <p class="group-foot">${plural(state.recipes.length, 'recipe')} and ${plural(state.shopping.length, 'shopping item')} on this device. Backups include photos, your plan and what Basil remembers, never your token or API key. Save one to Files now and then: if iOS clears website data, this is how you get your recipes back.</p>
  </div>`;
}

async function exportBackup() {
  const data = { app: 'simmer', version: 1, exportedAt: new Date().toISOString(), recipes: state.recipes, shopping: state.shopping, memory: chat.memory() };
  const name = `simmer-backup-${todayKey()}.json`;
  const file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Simmer backup' }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  flash('Backup saved');
}

function validRecipe(r) {
  return r && typeof r.id === 'string' && typeof r.title === 'string' && Array.isArray(r.ingredients) && Array.isArray(r.steps);
}

async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return flash("That file isn't a Simmer backup"); }
  if (!data || data.app !== 'simmer' || !Array.isArray(data.recipes)) return flash("That file isn't a Simmer backup");
  const recipes = data.recipes.filter(validRecipe).map((r) => ({ ...newRecipe(), ...r }));
  const shopping = (Array.isArray(data.shopping) ? data.shopping : []).filter((i) => i && typeof i.text === 'string')
    .map((i) => ({ ...newShopItem(i.text, i.source || ''), ...i }));
  const replacing = recipes.filter((r) => byId(r.id)).length;
  openSheet(`<h3>Import backup?</h3>
    <p class="sub">${plural(recipes.length, 'recipe')} and ${plural(shopping.length, 'shopping item')} from ${esc(String(data.exportedAt || 'an earlier backup').slice(0, 10))}.${replacing ? ` ${plural(replacing, 'recipe')} already here will be replaced with the backup's version.` : ''} Nothing else is removed.</p>
    <div class="actions"><button class="btn-accent" data-action="confirm-import">Import</button><button class="btn-quiet wide" data-action="close-sheet">Cancel</button></div>`,
  { confirmImport: async () => {
    await db.putMany('recipes', recipes);
    await db.putMany('shopping', shopping);
    if (Array.isArray(data.memory)) chat.addMemories(data.memory);
    await loadAll();
    closeSheet();
    render();
    flash(`Imported ${plural(recipes.length, 'recipe')}`);
  } });
}

// ───────────────────────── Sheets & flashes ─────────────────────────

let sheetHandlers = {};
function openSheet(html, handlers = {}) {
  sheetHandlers = handlers;
  $('#sheet-host').innerHTML = `<div class="sheet-backdrop" data-action="backdrop"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`;
}
function closeSheet() { $('#sheet-host').innerHTML = ''; sheetHandlers = {}; }

function menuSheet(title, items) {
  openSheet(`${title ? `<h3>${esc(title)}</h3>` : ''}<div class="menu card">${items.map((it) =>
    it.href ? `<a href="${esc(it.href)}" ${it.target ? `target="${it.target}" rel="noopener"` : ''} data-action="close-sheet" class="${it.danger ? 'danger' : ''}">${icon(it.icon)}${esc(it.label)}</a>`
      : `<button data-action="${it.action}" ${it.id ? `data-id="${it.id}"` : ''} class="${it.danger ? 'danger' : ''}">${icon(it.icon)}${esc(it.label)}</button>`).join('')}</div>
    <div class="actions"><button class="btn-quiet wide" data-action="close-sheet">Cancel</button></div>`);
}

let flashTimer;
function flash(text) {
  const host = $('#flash-host');
  host.innerHTML = `<div class="flash" role="status">${esc(text)}</div>`;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { host.innerHTML = ''; }, 2200);
}

async function copyText(text, done = 'Copied') {
  try { await navigator.clipboard.writeText(text); flash(done); }
  catch { prompt('Copy this:', text); }
}

// ───────────────────────── Images ─────────────────────────

async function resizeToJPEG(blob, maxSide = 1600, quality = 0.82) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvasJPEG(canvas, quality);
}
function bytesToDataURL(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:image/jpeg;base64,' + btoa(bin);
}

// ───────────────────────── Actions ─────────────────────────

const actions = {
  ...chat.actions,
  sample: async () => {
    closeSheet();
    const r = starterRecipe();
    // Its photo ships with the app, so the sample looks right even offline.
    try { r.imageData = bytesToDataURL(await resizeToJPEG(await (await fetch('brand/shakshuka.jpg')).blob())); }
    catch { r.imageURL = new URL('brand/shakshuka.jpg', location.href).href; }
    await saveRecipe(r);
    if (route().name !== 'home') go('#/'); else render();
    flash('Sample recipe added');
  },
  'write-it': () => { closeSheet(); state.edit = null; startReview(emptyDraft()); },
  filter: (el) => { state.filter = el.dataset.filter; render(); },
  fav: async (el, ev) => {
    ev.preventDefault();
    const r = byId(el.dataset.id);
    r.isFavorite = !r.isFavorite;
    await saveRecipe(r);
    closeSheet();
    render();
  },
  section: (el) => { state.detail.section = el.dataset.section; render(); },
  servings: (el) => {
    const d = state.detail, r = byId(d.id), base = baseServings(r?.yieldText);
    if (!base) return;
    d.servings = Math.min(99, Math.max(1, (d.servings || base) + +el.dataset.delta));
    d.listed = new Set(); // the amounts changed, so what's on the list no longer matches
    render();
  },
  'servings-reset': () => { state.detail.servings = null; state.detail.listed = new Set(); render(); },
  check: (el) => {
    const i = +el.dataset.index, c = state.detail.checked;
    c.has(i) ? c.delete(i) : c.add(i);
    render();
  },
  step: (el) => { const i = +el.dataset.index; state.detail.current = state.detail.current === i ? null : i; render(); },
  // One ingredient onto the shopping list (the basket on its row).
  'list-one': async (el) => {
    const d = state.detail, r = forCooking(byId(d.id)), i = +el.dataset.index;
    if (!r || d.listed.has(i)) return;
    await saveShop(newShopItem(r.ingredients[i], r.title));
    d.listed.add(i);
    render();
    flash('Added to Shopping');
  },
  // Everything still needed: not ticked as "have it", not already added. From the recipe's menu
  // (no ticks to go by), that's every ingredient.
  'to-list': async (el) => {
    const r = forCooking(byId(el.dataset.id)), d = state.detail;
    const onPage = route().name === 'r' && d.id === r.id && !$('#sheet-host').firstChild;
    closeSheet();
    const picks = r.ingredients.map((line, i) => [line, i]).filter(([, i]) => !onPage || (!d.checked.has(i) && !d.listed.has(i)));
    for (const [line, i] of picks) { await saveShop(newShopItem(line, r.title)); if (d.id === r.id) d.listed.add(i); }
    render();
    flash(`Added ${plural(picks.length, 'item')} to Shopping`);
  },
  homeview: (el) => sendToHomeView(byId(el.dataset.id)),
  retry: () => { const r = byId(state.launch?.id); if (r) sendToHomeView(r); },
  'dismiss-toast': () => { state.launch = null; renderToast(); },
  opened: () => { toastTimer = setTimeout(() => { if (state.launch?.phase === 'ready') { state.launch = null; renderToast(); } }, 8000); },
  'share-page': async () => {
    const L = state.launch, r = byId(L?.id);
    try { await navigator.share({ url: L.liveURL, title: r?.title }); } catch { /* cancelled */ }
  },
  'copy-page': () => copyText(state.launch.liveURL, 'Page link copied'),
  more: (el) => {
    const r = byId(el.dataset.id);
    const items = [
      { href: `#/edit/${encodeURIComponent(r.id)}`, icon: 'pencil', label: 'Edit' },
      { action: 'fav', id: r.id, icon: 'heart', label: r.isFavorite ? 'Unfavorite' : 'Favorite' },
      { action: 'plan-open', id: r.id, icon: 'calendar', label: 'Plan for a Day…' },
      { action: 'to-list', id: r.id, icon: 'basket', label: 'Add to Shopping List' },
    ];
    if (hasClaude()) items.splice(1, 0, { action: 'basil-about', id: r.id, icon: 'leaf', label: 'Ask Basil to Change It…' });
    if (r.publishedURL) {
      const link = safariLink(r.publishedURL);
      items.push({ href: link.href, target: link.target, icon: 'compass', label: 'Open Page in Safari' },
        { action: 'copy-link', id: r.id, icon: 'link', label: 'Copy Page Link' },
        { action: 'unpublish', id: r.id, icon: 'eyeOff', label: 'Unpublish Page' });
    }
    items.push({ action: 'delete', id: r.id, icon: 'trash', label: 'Delete', danger: true });
    menuSheet(r.title, items);
  },
  'copy-link': (el) => { closeSheet(); copyText(byId(el.dataset.id).publishedURL, 'Page link copied'); },
  unpublish: async (el) => {
    closeSheet();
    const r = byId(el.dataset.id);
    await unpublishRecipe({ recipe: r, settings });
    await saveRecipe(r);
    render();
    flash('Page removed');
  },
  delete: (el) => {
    const r = byId(el.dataset.id);
    openSheet(`<h3>Delete ${esc(r.title)}?</h3><p class="sub">This removes it from Simmer${r.publishedURL ? ' and takes its HomeView page down' : ''}. It can't be undone.</p>
      <div class="actions"><button class="btn-accent danger" data-action="delete-yes" data-id="${r.id}">Delete Recipe</button><button class="btn-quiet wide" data-action="close-sheet">Cancel</button></div>`);
  },
  'delete-yes': async (el) => {
    const r = byId(el.dataset.id);
    closeSheet();
    if (r.publishedURL) unpublishRecipe({ recipe: structuredClone(r), settings }); // fire and forget, like the app
    await deleteRecipe(r);
    if (state.launch?.id === r.id) state.launch = null;
    go('#/');
  },
  'plan-open': (el) => openPlanSheet(byId(el.dataset.id)),
  'plan-save': async (el) => {
    const r = byId(el.dataset.id);
    const v = $('#plan-date').value;
    if (!v) return;
    r.plannedFor = v;
    await saveRecipe(r);
    closeSheet();
    render();
    flash(`Planned for ${new Date(v + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}`);
  },
  unplan: async (el) => {
    const r = byId(el.dataset.id);
    r.plannedFor = null;
    await saveRecipe(r);
    closeSheet();
    render();
  },
  'plan-pick': (el) => {
    const day = el.dataset.day;
    const list = [...state.recipes].sort((a, b) => a.title.localeCompare(b.title));
    openSheet(`<h3>${new Date(day + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
      <div class="menu card">${list.map((r) => `<button data-action="plan-day" data-id="${r.id}" data-day="${day}">${icon('book')}${esc(r.title)}</button>`).join('')}</div>
      <div class="actions"><button class="btn-quiet wide" data-action="close-sheet">Cancel</button></div>`);
  },
  'plan-day': async (el) => {
    const r = byId(el.dataset.id);
    r.plannedFor = el.dataset.day;
    await saveRecipe(r);
    closeSheet();
    render();
  },
  'shop-toggle': async (el) => {
    const i = state.shopping.find((x) => x.id === el.dataset.id);
    i.isDone = !i.isDone;
    await saveShop(i);
    render();
  },
  'shop-delete': async (el) => {
    await db.delete('shopping', el.dataset.id);
    state.shopping = state.shopping.filter((x) => x.id !== el.dataset.id);
    render();
  },
  'share-list': async () => {
    const text = shoppingText();
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* cancelled */ } }
    else copyText(text, 'List copied');
  },
  'list-menu': () => menuSheet('Shopping list', [
    { action: 'to-reminders', icon: 'list', label: 'Send to Reminders' },
    { action: 'copy-list', icon: 'clip', label: 'Copy List' },
    { action: 'clear-checked', icon: 'check', label: 'Clear Checked' },
    { action: 'clear-all', icon: 'trash', label: 'Clear All', danger: true },
  ]),
  'copy-list': () => { closeSheet(); copyText(shoppingText(), 'List copied'); },
  // Reminders has no door for web apps, but the Shortcuts app does: a shortcut the user makes
  // once takes the list as text and adds a reminder per line.
  'to-reminders': () => {
    const name = settings.remindersShortcut.trim(), text = shoppingText();
    if (!text) { closeSheet(); return flash('Nothing left to buy'); }
    if (!name) return remindersHelp();
    closeSheet();
    location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(text)}`;
  },
  'reminders-help': () => remindersHelp(),
  'ask-basil': (el) => chat.ask(el.dataset.prompt),
  'basil-about': (el) => { closeSheet(); chat.prefill(`In my ${byId(el.dataset.id).title} recipe, `); },
  'clear-checked': async () => {
    for (const i of state.shopping.filter((x) => x.isDone)) await db.delete('shopping', i.id);
    state.shopping = state.shopping.filter((x) => !x.isDone);
    closeSheet(); render();
  },
  'clear-all': async () => { await db.clear('shopping'); state.shopping = []; closeSheet(); render(); },
  paste: async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!t) return flash('The clipboard is empty');
      state.addText = t;
      render();
      if (looksLikePayload(t)) runImport(t); // recipe data (e.g. from another Simmer): go to review
    } catch {
      flash('Long-press the box and choose Paste');
      $('#add-text')?.focus();
    }
  },
  'filter-tag': (el, ev) => {
    ev.preventDefault();
    const t = el.dataset.tag;
    if (cuisineNames().has(t.toLowerCase())) { state.cuisine = cap(t); state.tag = ''; } else { state.tag = cap(t); state.cuisine = ''; }
    state.filter = 'all'; state.search = ''; go('#/');
  },
  'tags-suggest': () => {
    syncLinesFromDOM();
    const d = state.edit.draft;
    d.tags = mergeTags(d.tags || [], smartTags(d)).slice(0, 6);
    const input = $('#tags-input');
    if (input) input.value = d.tags.join(', ');
    if (!d.tags.length) flash('Add ingredients first, then try again');
  },
  'steps-regroup': () => {
    syncLinesFromDOM();
    const d = state.edit.draft, before = d.steps.filter((x) => x.trim()).length;
    d.steps = splitForHomeView(d.steps.filter((x) => x.trim()));
    render();
    flash(before === d.steps.length ? 'Steps already suit HomeView' : `${before} steps → ${d.steps.length}`);
  },
  'photo-search': () => { syncLinesFromDOM(); searchPhotos(); },
  'photo-pick': (el) => pickPhoto(+el.dataset.index),
  'clear-picks': () => { state.cuisine = ''; state.tag = ''; render(); },
  'claude-cancel': () => state.claude.controller?.abort(),
  'ai-tidy': (el) => runRecipeAI(byId(el.dataset.id), 'tidy'),
  'ai-nutrition': (el) => runRecipeAI(byId(el.dataset.id), 'nutrition'),
  'ai-stop': () => state.ai.controller?.abort(),
  'macro-details': () => { state.detail.breakdown = !state.detail.breakdown; render(); },
  'claude-model': (el) => { settings.claudeModel = el.dataset.model; saveSettings(); render(); },
  'claude-check': async () => {
    state.claude.keyCheck = 'checking'; render();
    try { state.claude.keyCheck = { ok: true, text: await checkKey(settings.claudeKey.trim(), settings.claudeModel) }; }
    catch (err) { state.claude.keyCheck = { ok: false, text: err.message }; }
    if (route().name === 'settings') render();
  },
  'clear-add': () => { state.addText = ''; render(); $('#add-text')?.focus(); },
  'run-import': () => runImport(state.addText),
  'step-min': (el) => {
    const d = state.edit.draft, k = el.dataset.key;
    d[k] = Math.max(0, Math.min(k === 'prepMinutes' ? 600 : 1440, (d[k] || 0) + +el.dataset.delta));
    $(`#v-${k}`).textContent = d[k] ? formatMinutes(d[k]) : '–';
  },
  'line-add': (el) => {
    syncLinesFromDOM();
    const list = state.edit.draft[el.dataset.list];
    list.push('');
    render();
    const areas = document.querySelectorAll(`textarea[data-list="${el.dataset.list}"]`);
    areas[areas.length - 1]?.focus();
  },
  'line-delete': (el) => { syncLinesFromDOM(); state.edit.draft[el.dataset.list].splice(+el.dataset.index, 1); render(); },
  'line-move': (el) => {
    syncLinesFromDOM();
    const list = state.edit.draft[el.dataset.list], i = +el.dataset.index, j = i + +el.dataset.dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    render();
  },
  'remove-photo': () => { syncLinesFromDOM(); Object.assign(state.edit.draft, { imageData: null, imageURL: null, imageCredit: null }); render(); },
  'cancel-edit': () => {
    const e = state.edit;
    state.edit = null;
    resetFinder();
    if (e?.mode === 'existing') history.back(); else go(state.addText ? '#/add' : '#/');
  },
  'save-edit': () => saveEdit(),
  connect: async () => {
    state.checking = true; state.setupLog = []; state.setupError = null; render();
    try { state.setupLog = await publisherFor(settings).setUp(); }
    catch (err) { state.setupError = err.message; }
    state.checking = false;
    if (route().name === 'settings') render();
  },
  export: () => exportBackup(),
  'confirm-import': () => sheetHandlers.confirmImport?.(),
  'close-sheet': () => closeSheet(),
  backdrop: (el, ev) => { if (ev.target === el) closeSheet(); },
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  // Links keep their default navigation; buttons inside links (favorite) stop it.
  if (el.tagName === 'BUTTON') ev.preventDefault();
  fn(el, ev);
});

document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (chat.input(t)) return;
  if (t.id === 'search') {
    state.search = t.value;
    $('#grid').innerHTML = gridHTML();
  } else if (t.id === 'add-text') {
    const had = !!state.addText.trim();
    state.addText = t.value;
    const btn = $('[data-action="run-import"]');
    if (btn) btn.disabled = !t.value.trim();
    if (had !== !!t.value.trim()) { const pos = t.selectionStart; render(); const n = $('#add-text'); n.focus(); n.setSelectionRange(pos, pos); }
  } else if (t.dataset.field === 'tags' && state.edit) {
    state.edit.draft.tags = t.value.split(',').map((x) => x.trim()).filter(Boolean);
  } else if (t.dataset.field && state.edit) {
    state.edit.draft[t.dataset.field] = t.value;
    if (t.dataset.field === 'title') $('#save-btn').disabled = !t.value.trim();
  } else if (t.dataset.list && state.edit) {
    state.edit.draft[t.dataset.list][+t.dataset.index] = t.value;
  } else if (t.dataset.setting) {
    settings[t.dataset.setting] = t.value.trim();
    saveSettings();
    if (t.dataset.setting === 'claudeKey') {
      state.claude.keyCheck = null;
      const b = $('[data-action="claude-check"]');
      if (b) b.disabled = !hasClaude();
    }
    const btn = $('[data-action="connect"]');
    if (btn) btn.disabled = state.checking || !isConfigured(settings);
  }
  if (t.matches('textarea[data-autosize]')) autosize(t);
});

document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.dataset.settingBool) { settings[t.dataset.settingBool] = t.checked; saveSettings(); }
  else if (t.id === 'pick-cuisine' || t.id === 'pick-tag') { state[t.id === 'pick-cuisine' ? 'cuisine' : 'tag'] = t.value; render(); }
  else if (t.id === 'photo-input' && t.files[0]) {
    syncLinesFromDOM();
    try {
      Object.assign(state.edit.draft, { imageData: bytesToDataURL(await resizeToJPEG(t.files[0])), imageURL: null, imageCredit: null });
      render();
    } catch { flash("Couldn't read that photo"); }
  } else if (t.id === 'backup-input' && t.files[0]) {
    await importBackup(t.files[0]);
    t.value = '';
  }
});

document.addEventListener('submit', async (ev) => {
  if (chat.submit(ev.target)) { ev.preventDefault(); return; }
  if (ev.target.dataset.form !== 'add-item') return;
  ev.preventDefault();
  const input = $('#new-item');
  const text = input.value.trim();
  if (!text) return;
  await saveShop(newShopItem(text));
  render();
  $('#new-item').focus();
});

// Return sends a message to Basil (Shift+Return for a new line).
document.addEventListener('keydown', (ev) => {
  if (ev.target.id === 'basil-input' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
    ev.preventDefault();
    ev.target.form.requestSubmit();
  }
});

function autosize(t) {
  if (CSS.supports?.('field-sizing', 'content')) return;
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 'px';
}

// ───────────────────────── Boot ─────────────────────────

async function loadAll() {
  state.recipes = await db.all('recipes');
  state.shopping = await db.all('shopping');
}

/**
 * Recipes saved before Simmer went UK metric: converted once ("1 cup / 240 ml" → "240 ml",
 * "1.5 lb" → "680 g", 350°F → 180°C). A current nutrition estimate stays current (same food), and
 * a published page is republished with the new amounts.
 */
async function metricAll() {
  for (const r of state.recipes.filter((x) => x.units !== 'uk')) {
    const fresh = r.nutrition && !nutritionStale(r);
    const changed = metricRecipe(r);
    r.units = 'uk';
    if (fresh && changed) r.nutrition = { ...r.nutrition, basis: nutritionBasis(r) };
    await saveRecipe(r);
    if (changed && r.publishedHash) prepareAhead(r);
  }
}

/** Recipe data in the address (#import=<payload>), e.g. a link made by another Simmer. */
function takeImportFromHash() {
  const h = location.hash;
  if (!h.startsWith('#import=')) return false;
  try {
    const draft = importPayload(h, settings);
    state.edit = { mode: 'new', id: null, draft, fromPayload: true };
    history.replaceState(null, '', '#/review');
  } catch (err) {
    history.replaceState(null, '', '#/add');
    setTimeout(() => flash(err.message), 300);
  }
  return true;
}

window.addEventListener('hashchange', () => { takeImportFromHash(); render(); });
window.addEventListener('scroll', onScroll, { passive: true });

(async function boot() {
  await loadAll();
  await metricAll();
  takeImportFromHash();
  render();
  persist();
  fillMissingPhotos();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();

// For checks from the browser console.
window.simmer = { state, settings, render };
