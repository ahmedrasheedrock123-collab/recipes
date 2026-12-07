// The Basil tab: a chat with Simmer's kitchen assistant. You type or talk; Basil answers as it
// writes, shows recipe cards, and remembers what you tell it about yourself.
//
// What Basil is and does lives in core/assistant.js. This file is the screen: the conversation,
// the cards, the memory sheet, the microphone and the voice. The chat and the memory are kept
// on this device (localStorage); the memory also goes into backups.
import { icon } from './icons.js';
import { escapeHTML as esc } from './core/page-renderer.js';
import { metaLine } from './core/recipe.js';
import { ASSISTANT, remember, forget, buildSystem, realSuggestions, historyMessages, recipeText, recipeFields, recipeDiff, changedLabel } from './core/assistant.js';
import { richText, speakable } from './core/rich-text.js';
import { viaWsrv } from './core/claude-web.js';
import { chatWithClaude, pagePhoto } from './claude.js';
import { findPhotos } from './photos.js';
import { canListen, canSpeak, listen, speak, stopSpeaking, primeSpeech } from './voice.js';

const CHAT_KEY = 'simmer.chat', MEMORY_KEY = 'simmer.memory';
const KEEP = 60; // messages kept on the device

const read = (key) => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };

const STARTERS = [
  ['flame', 'What should I cook tonight?'],
  ['sparkles', 'Find me something new I’d love'],
  ['calendar', 'Plan my dinners for this week'],
  ['basket', 'Help me use up what’s in my fridge'],
];
const WORKING = {
  web_search: 'Searching the web…', suggest_recipes: 'Picking recipes for you…', show_saved_recipes: 'Looking through your recipes…',
  remember: 'Making a note…', forget: 'Updating my notes…', add_to_shopping_list: 'Adding to your shopping list…', plan_recipe: 'Updating your plan…',
  open_recipe: 'Reading the recipe…', edit_recipe: 'Updating the recipe…', create_recipe: 'Saving the recipe…',
};

/**
 * `app` is what the chat needs from the rest of Simmer: state, settings, saveSettings, hasClaude,
 * artwork, flash, render, route, go, saveRecipe, saveShop, newShopItem, openSheet, closeSheet,
 * importLink, recipeChanged (after Basil edits one: republish its page), addRecipe (fields → saved
 * recipe, with a photo search).
 */
export function createChat(app) {
  const chat = {
    messages: read(CHAT_KEY).filter((m) => m && (m.role === 'user' || m.role === 'assistant')),
    memory: read(MEMORY_KEY).filter((m) => m && typeof m.text === 'string'),
    busy: false, controller: null, draft: '', ear: null,
  };
  const { settings } = app;
  const here = () => app.route().name === 'basil';
  const $ = (sel) => document.querySelector(sel);
  const saveChat = () => write(CHAT_KEY, chat.messages.slice(-KEEP).map(({ pending, working, ...m }) => m));
  const saveMemory = () => write(MEMORY_KEY, chat.memory);
  const toEnd = () => window.scrollTo(0, document.documentElement.scrollHeight);
  const repaint = () => { if (here()) app.render(); };

  // ── The screen ──

  function cardHTML(c, mi, ci) {
    if (c.kind === 'saved') {
      const r = app.state.recipes.find((x) => x.id === c.id);
      if (!r) return '';
      return `<a class="rcard" href="#/r/${encodeURIComponent(r.id)}"><span class="rcard-img">${app.artwork(r, 480, 330)}</span>
        <div class="rcard-body"><span class="rcard-site">${c.fresh ? 'Saved to your recipes' : 'In your recipes'}</span><b>${esc(r.title)}</b><p>${esc(metaLine(r))}</p></div></a>`;
    }
    if (c.kind === 'edited') {
      const r = app.state.recipes.find((x) => x.id === c.id);
      if (!r) return '';
      const what = changedLabel(Object.keys(c.before || {}));
      return `<article class="rcard"><a class="rcard-img" href="#/r/${encodeURIComponent(r.id)}">${app.artwork(r, 480, 330)}</a>
        <div class="rcard-body"><span class="rcard-site">${c.undone ? 'Change undone' : 'Recipe updated'}</span><b>${esc(r.title)}</b>
          <p>${c.undone ? `Back to how it was.` : `Changed ${esc(what)}.`}</p>
          <div class="rcard-actions"><a class="mini-btn solid" href="#/r/${encodeURIComponent(r.id)}">Open</a>
          ${c.undone ? '' : `<button class="mini-btn ghost" data-action="basil-undo" data-m="${mi}" data-c="${ci}">${icon('undo', 14, 2.2)} Undo</button>`}</div></div></article>`;
    }
    return `<article class="rcard">
      <a class="rcard-img" href="${esc(c.url)}" target="_blank" rel="noopener" data-card="${esc(c.url)}" aria-label="Open ${esc(c.title)} on ${esc(c.site)}">${app.artwork({ title: c.title, imageURL: c.image ? viaWsrv(c.image, 600) : null }, 480, 330)}</a>
      <div class="rcard-body"><span class="rcard-site">${esc(c.site)}</span><b>${esc(c.title)}</b><p>${esc(c.why)}</p>
        <div class="rcard-actions"><button class="mini-btn solid" data-action="basil-add" data-m="${mi}" data-c="${ci}">${icon('plus', 14, 2.4)} Add</button>
        <button class="mini-btn ghost" data-action="basil-skip" data-m="${mi}" data-c="${ci}">Not for me</button></div></div></article>`;
  }

  function botInner(m, mi) {
    const cards = (m.cards || []).map((c, ci) => cardHTML(c, mi, ci)).join('');
    return `${richText(m.text)}${cards ? `<div class="card-strip">${cards}</div>` : ''}${m.error ? `<p class="msg err">${esc(m.error)}</p>` : ''}${
      m.pending ? (m.working ? `<span class="tool-note"><span class="spinner tiny"></span>${esc(m.working)}</span>` : m.text ? '' : '<span class="dots"><i></i><i></i><i></i></span>') : ''}`;
  }

  const msgHTML = (m, i) => (m.role === 'user'
    ? `<div class="msg user">${esc(m.text)}</div>`
    : `<div class="msg bot" ${m.pending ? 'id="live-msg"' : ''}>${botInner(m, i)}</div>`);

  function emptyHTML() {
    if (!app.hasClaude()) {
      return `<div class="chat-empty"><span class="avatar big">${icon('leaf', 36)}</span><h2>Meet ${ASSISTANT}</h2>
        <p>${ASSISTANT} is your kitchen sidekick: ask what to cook, find new recipes that suit you, plan the week. It learns your taste as you go. It runs on Claude, so it needs your Claude API key.</p>
        <a class="btn-accent" href="#/settings">Add a Claude key in Settings</a></div>`;
    }
    return `<div class="chat-empty"><span class="avatar big">${icon('leaf', 36)}</span><h2>Hi, I’m ${ASSISTANT}</h2>
      <p>Ask me anything about cooking${canListen() ? ', or tap the mic and just talk' : ''}. I learn what you like as we go.</p>
      <div class="suggests">${STARTERS.map(([ic, text]) => `<button class="suggest" data-action="basil-ask" data-prompt="${esc(text)}">${icon(ic, 18)}<span>${text}</span></button>`).join('')}</div></div>`;
  }

  function composerHTML() {
    const live = !!chat.ear;
    return `<form class="composer" data-form="basil"><div class="composer-in">
      ${canListen() ? `<button type="button" class="round-btn ${live ? 'live' : ''}" data-action="basil-mic" aria-label="${live ? 'Stop listening' : 'Talk to ' + ASSISTANT}" aria-pressed="${live}">${icon('mic', 20)}</button>` : ''}
      <textarea id="basil-input" rows="1" placeholder="${live ? 'Listening…' : `Ask ${ASSISTANT} anything…`}" enterkeyhint="send" autocomplete="off" aria-label="Message">${esc(chat.draft)}</textarea>
      ${chat.busy
    ? `<button type="button" class="round-btn send" data-action="basil-stop" aria-label="Stop">${icon('stop', 20)}</button>`
    : `<button class="round-btn send" aria-label="Send">${icon('send', 20, 2.3)}</button>`}
    </div></form>`;
  }

  function view() {
    const n = chat.memory.length;
    return `<div class="page chat-page">
      <header class="chat-head"><span class="avatar">${icon('leaf', 22)}</span>
        <div class="who"><b>${ASSISTANT}</b><small>${n ? `Knows ${n} thing${n === 1 ? '' : 's'} about you` : 'Your kitchen sidekick'}</small></div>
        ${canSpeak() ? `<button class="icon-btn ${settings.speakReplies ? 'on' : ''}" data-action="basil-voice" aria-pressed="${!!settings.speakReplies}" aria-label="Read replies aloud">${icon(settings.speakReplies ? 'volume' : 'volumeOff', 19)}</button>` : ''}
        <button class="icon-btn" data-action="basil-menu" aria-label="More">${icon('more')}</button>
      </header>
      ${chat.messages.length ? `<div class="msgs" id="msgs">${chat.messages.map(msgHTML).join('')}</div>` : emptyHTML()}
    </div>${app.hasClaude() ? composerHTML() : ''}`;
  }

  function paintLive(m) {
    const el = $('#live-msg');
    if (!el || !here()) return;
    el.innerHTML = botInner(m, chat.messages.indexOf(m));
    toEnd();
  }

  // ── A turn ──

  function handlers(live, numbered) {
    return {
      remember: ({ fact }) => { chat.memory = remember(chat.memory, fact); saveMemory(); return 'Remembered.'; },
      forget: ({ about }) => {
        const f = forget(chat.memory, about);
        chat.memory = f.memory; saveMemory();
        return f.removed.length ? `Forgot: ${f.removed.map((m) => m.text).join('; ')}` : 'Nothing remembered matched that.';
      },
      suggest_recipes: ({ recipes }, { searched }) => {
        const ok = realSuggestions(recipes, searched, app.state.recipes);
        if (!ok.length) return 'None of those can be shown: each link must be exactly as it appeared in your web_search results, and not a recipe they already have. Search again and use the exact links.';
        for (const s of ok) {
          const card = { kind: 'web', ...s, image: null };
          live.cards.push(card);
          // The card's photo: from the recipe's own page, else a free photo of the dish.
          pagePhoto(s.url).catch(() => null)
            .then((p) => p?.image || findPhotos(s.title, { limit: 1 }).then((f) => f[0]?.full || f[0]?.thumb))
            .then((image) => {
              if (!image) return;
              card.image = image; saveChat();
              document.querySelectorAll('[data-card]').forEach((el) => {
                if (el.dataset.card === s.url) el.innerHTML = app.artwork({ title: s.title, imageURL: viaWsrv(image, 600) }, 480, 330);
              });
            }).catch(() => {});
        }
        paintLive(live);
        return `Showing ${ok.length} card${ok.length === 1 ? '' : 's'}: ${ok.map((s) => s.title).join('; ')}.`;
      },
      show_saved_recipes: ({ numbers }) => {
        const found = [...new Set(Array.isArray(numbers) ? numbers : [])].map((n) => numbered[n - 1]).filter(Boolean);
        for (const r of found) live.cards.push({ kind: 'saved', id: r.id, title: r.title });
        paintLive(live);
        return found.length ? `Showing: ${found.map((r) => r.title).join('; ')}.` : 'No recipes have those numbers.';
      },
      add_to_shopping_list: async ({ items }) => {
        const list = (Array.isArray(items) ? items : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 40);
        for (const text of list) await app.saveShop(app.newShopItem(text, ASSISTANT));
        return list.length ? `Added ${list.length} item${list.length === 1 ? '' : 's'} to the shopping list.` : 'There was nothing to add.';
      },
      open_recipe: ({ number }) => {
        const r = numbered[number - 1];
        if (!r) throw new Error('No recipe has that number.');
        return recipeText(r);
      },
      edit_recipe: async ({ number, ...input }) => {
        const r = numbered[number - 1];
        if (!r) throw new Error('No recipe has that number.');
        const { before, after } = recipeDiff(r, recipeFields(input, { base: r }));
        const fields = Object.keys(after);
        if (!fields.length) return 'That is already how the recipe is: nothing changed.';
        Object.assign(r, after);
        await app.saveRecipe(r);
        app.recipeChanged(r);
        live.cards.push({ kind: 'edited', id: r.id, title: r.title, before });
        paintLive(live);
        return `Saved. Changed ${changedLabel(fields)} of "${r.title}". It now reads:\n${recipeText(r)}`;
      },
      create_recipe: async (input) => {
        const r = await app.addRecipe(recipeFields(input));
        numbered.unshift(r);
        live.cards.push({ kind: 'saved', id: r.id, title: r.title, fresh: true });
        paintLive(live);
        return `Saved "${r.title}" to their recipes (now number 1 in the box).`;
      },
      plan_recipe: async ({ number, date }) => {
        const r = numbered[number - 1];
        if (!r) throw new Error('No recipe has that number.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new Error('date must be YYYY-MM-DD.');
        r.plannedFor = date;
        await app.saveRecipe(r);
        return `Planned ${r.title} for ${date}.`;
      },
    };
  }

  async function send(text, { voice = false } = {}) {
    const said = String(text || '').trim();
    if (!said || chat.busy || !app.hasClaude()) return;
    const aloud = voice || settings.speakReplies;
    stopSpeaking();
    if (aloud) primeSpeech();
    chat.messages.push({ role: 'user', text: said, at: Date.now() });
    const messages = historyMessages(chat.messages);
    const live = { role: 'assistant', text: '', cards: [], pending: true, at: Date.now() };
    chat.messages.push(live);
    Object.assign(chat, { busy: true, draft: '', controller: new AbortController() });
    repaint(); toEnd();
    // Numbered newest first: the order Basil sees is the order its tools refer to.
    const numbered = [...app.state.recipes].sort((a, b) => b.createdAt - a.createdAt);
    try {
      const out = await chatWithClaude({
        apiKey: settings.claudeKey.trim(), model: settings.claudeModel,
        system: buildSystem({ memory: chat.memory, recipes: numbered }), messages,
        handlers: handlers(live, numbered), signal: chat.controller.signal,
        onText: (_piece, all) => { live.text = all; live.working = ''; paintLive(live); },
        onTool: (name) => { live.working = WORKING[name] || ''; paintLive(live); },
      });
      live.text = out.text || live.text;
      if (!live.text && !live.cards.length) live.text = 'Done.';
    } catch (err) {
      if (err.kind !== 'aborted') live.error = err.message;
      else if (!live.text && !live.cards.length) chat.messages.pop();
    }
    delete live.pending; delete live.working;
    chat.busy = false;
    saveChat();
    repaint(); if (here()) toEnd();
    if (aloud && live.text && !live.error) speak(speakable(live.text));
  }

  // ── Memory sheet ──

  function memorySheet() {
    app.openSheet(`<h3>What ${ASSISTANT} remembers</h3>
      <p class="sub">${ASSISTANT} notes lasting things you mention (what you eat, who you cook for, what you passed on) and uses them every time. They stay on this device and go only to Claude when you chat.</p>
      ${chat.memory.length ? `<ul class="mem-list card">${chat.memory.map((m) => `<li><span>${esc(m.text)}</span><button class="x" data-action="mem-delete" data-id="${esc(m.id)}" aria-label="Forget this">${icon('x', 15, 2.2)}</button></li>`).join('')}</ul>` : ''}
      <form class="mem-add" data-form="mem-add"><input id="mem-new" placeholder="e.g. I don’t eat pork" aria-label="Tell ${ASSISTANT} something about you" autocomplete="off" enterkeyhint="done"><button class="mini-btn solid">Add</button></form>
      <div class="actions"><button class="btn-quiet wide" data-action="close-sheet">Done</button></div>`);
  }

  const cardAt = (el) => chat.messages[+el.dataset.m]?.cards?.[+el.dataset.c];

  const actions = {
    'basil-ask': (el) => send(el.dataset.prompt),
    'basil-stop': () => chat.controller?.abort(),
    'basil-mic': () => {
      if (chat.ear) { chat.ear.stop(); return; }
      stopSpeaking(); primeSpeech();
      chat.ear = listen({
        onText: (t) => { chat.draft = t; const box = $('#basil-input'); if (box) box.value = t; },
        onEnd: (t) => { chat.ear = null; repaint(); if (t) send(t, { voice: true }); },
        onError: (message) => app.flash(message),
      });
      repaint();
    },
    'basil-voice': () => {
      settings.speakReplies = !settings.speakReplies; app.saveSettings();
      if (settings.speakReplies) primeSpeech(); else stopSpeaking();
      repaint();
      app.flash(settings.speakReplies ? `${ASSISTANT} will read replies aloud` : 'Voice off');
    },
    'basil-menu': () => app.openSheet(`<h3>${ASSISTANT}</h3><div class="menu card">
        <button data-action="basil-memory">${icon('bulb')}What ${ASSISTANT} remembers${chat.memory.length ? ` (${chat.memory.length})` : ''}</button>
        <button data-action="basil-new" ${chat.messages.length ? '' : 'disabled'}>${icon('newChat')}Start a new chat</button></div>
      <div class="actions"><button class="btn-quiet wide" data-action="close-sheet">Cancel</button></div>`),
    'basil-memory': () => memorySheet(),
    'basil-new': () => { chat.controller?.abort(); stopSpeaking(); chat.messages = []; saveChat(); app.closeSheet(); repaint(); },
    'mem-delete': (el) => { chat.memory = chat.memory.filter((m) => m.id !== el.dataset.id); saveMemory(); memorySheet(); repaint(); },
    'basil-add': (el) => { const c = cardAt(el); if (c) app.importLink(c.url); },
    'basil-undo': async (el) => {
      const c = cardAt(el), r = c && app.state.recipes.find((x) => x.id === c.id);
      if (!r || c.undone) return;
      Object.assign(r, c.before);
      await app.saveRecipe(r);
      app.recipeChanged(r);
      c.undone = true; saveChat(); repaint();
      app.flash(`${r.title} is back to how it was`);
    },
    'basil-skip': (el) => {
      const m = chat.messages[+el.dataset.m], c = cardAt(el);
      if (!c) return;
      m.cards.splice(+el.dataset.c, 1);
      chat.memory = remember(chat.memory, `Passed on "${c.title}"${c.site ? ` (${c.site})` : ''}`);
      saveMemory(); saveChat(); repaint();
      app.flash(`Noted. ${ASSISTANT} will suggest fewer like that`);
    },
  };

  return {
    view,
    actions,
    /** After the screen is drawn: start at the latest message. */
    shown: () => { if (chat.messages.length) toEnd(); },
    /** Typing in the message box. True if the event was the chat's. */
    input: (t) => { if (t.id !== 'basil-input') return false; chat.draft = t.value; return true; },
    /** A form was submitted. True if it was one of the chat's. */
    submit: (form) => {
      if (form.dataset.form === 'basil') { send($('#basil-input')?.value ?? chat.draft); return true; }
      if (form.dataset.form === 'mem-add') {
        const text = $('#mem-new')?.value.trim();
        if (text) { chat.memory = remember(chat.memory, text); saveMemory(); memorySheet(); repaint(); }
        return true;
      }
      return false;
    },
    /** Opens the chat and asks something (used by "Ask Basil" buttons elsewhere). */
    ask: (prompt) => { app.go('#/basil'); setTimeout(() => send(prompt), 0); },
    /** Opens the chat with the start of a message typed in, for the cook to finish. */
    prefill: (text) => {
      chat.draft = text;
      app.go('#/basil');
      setTimeout(() => { const box = $('#basil-input'); if (box) { box.value = text; box.focus(); box.setSelectionRange(text.length, text.length); } }, 50);
    },
    openMemory: memorySheet,
    /** For backups. */
    memory: () => chat.memory,
    addMemories: (list) => { for (const m of list) if (m && typeof m.text === 'string') chat.memory = remember(chat.memory, m.text, m.at || Date.now()); saveMemory(); },
  };
}
