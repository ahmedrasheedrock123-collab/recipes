// Talking to Basil: the browser's own speech recognition (what you say → text) and speech
// synthesis (Basil's reply → a voice). Both run through the device; nothing extra is installed.
// Not every browser has them (speech recognition is missing in some), so the app asks first.

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
const synth = globalThis.speechSynthesis;

export const canListen = () => !!Recognition;
export const canSpeak = () => !!synth && typeof globalThis.SpeechSynthesisUtterance === 'function';

const MIC_ERRORS = {
  'not-allowed': 'Allow the microphone for Simmer to talk to Basil.',
  'service-not-allowed': 'Allow the microphone for Simmer to talk to Basil.',
  'audio-capture': "Couldn't find a microphone.",
  network: 'Speech recognition needs a connection.',
};

/**
 * Listens for one thing said. onText(text) as words arrive; onEnd(text) once, with everything
 * heard (possibly ''). Returns { stop() }: stop early and keep what was heard.
 */
export function listen({ onText = () => {}, onEnd = () => {}, onError = () => {} } = {}) {
  const rec = new Recognition();
  rec.lang = navigator.language || 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  let heard = '', done = false;
  const finish = () => { if (!done) { done = true; onEnd(heard.trim()); } };
  rec.onresult = (ev) => {
    heard = [...ev.results].map((r) => r[0].transcript).join(' ').replace(/\s+/g, ' ');
    onText(heard);
  };
  rec.onerror = (ev) => { if (MIC_ERRORS[ev.error]) onError(MIC_ERRORS[ev.error]); };
  rec.onend = finish;
  try { rec.start(); } catch { finish(); }
  return { stop: () => { try { rec.stop(); } catch { finish(); } } };
}

/** A pleasant voice in the device's language, preferring the better ones a device ships with. */
function pickVoice() {
  const lang = (navigator.language || 'en-US').toLowerCase(), base = lang.split('-')[0];
  const voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(base));
  const score = (v) => (v.lang.toLowerCase() === lang ? 4 : 0) + (/premium|enhanced|natural/i.test(v.name) ? 3 : 0)
    + (/samantha|daniel|karen|serena|moira|google/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0] || null;
}

/**
 * iOS only lets a page speak after a tap. Calling this inside the tap that sends a message
 * "unlocks" speech for the reply that arrives a few seconds later.
 */
export function primeSpeech() {
  if (!canSpeak()) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
}

/** Speaks text aloud, a sentence or two at a time (long single utterances get cut off). */
export function speak(text) {
  if (!canSpeak() || !text) return;
  synth.cancel();
  const voice = pickVoice();
  const parts = text.match(/[^.!?\n]+[.!?]*\s*/g) || [text];
  let chunk = '';
  const say = (t) => {
    if (!t.trim()) return;
    const u = new SpeechSynthesisUtterance(t.trim());
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.rate = 1.02;
    synth.speak(u);
  };
  for (const p of parts) {
    if ((chunk + p).length > 220) { say(chunk); chunk = ''; }
    chunk += p;
  }
  say(chunk);
}

export function stopSpeaking() { if (canSpeak()) synth.cancel(); }
