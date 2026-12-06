// The app's side of "Import with Claude": loads the Anthropic SDK (bundled in vendor/, only
// when first needed) and turns API errors into plain language. The request itself is built
// in core/claude-import.js.
//
// The API key is the user's own and lives only in this app's storage on their device. The SDK
// refuses to run in a browser unless told otherwise, because a key in a web page can be read by
// anyone using that page. That is the point here: it's the user's own key, on their own phone.
import { claudeImport, claudeNutrition, recipeAsText, ClaudeImportError, CLAUDE_MODELS } from './core/claude-import.js';
import { readPage } from './core/page-reader.js';
import { findWebPhotos, pagePhoto } from './core/claude-web.js';
import { runTurn } from './core/assistant.js';

let sdkPromise = null;
const loadSDK = () => (sdkPromise ||= import('../vendor/anthropic-sdk.js'));

async function client(apiKey) {
  const { default: Anthropic } = await loadSDK();
  return { Anthropic, client: new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 180_000 }) };
}

/** Any error from a Claude call → ClaudeImportError with a message a person can act on. */
function explain(err, Anthropic) {
  if (err instanceof ClaudeImportError) return err;
  const k = (kind, message) => new ClaudeImportError(message, { kind, cause: err });
  if (err instanceof Anthropic.APIUserAbortError) return k('aborted', 'Stopped.');
  if (err instanceof Anthropic.AuthenticationError) return k('key', "Your Claude API key wasn't accepted. Check it in Settings → Claude.");
  if (err instanceof Anthropic.PermissionDeniedError) return k('key', "Your Claude API key can't use this. Check the key and your account in the Claude Console.");
  if (err instanceof Anthropic.RateLimitError) return k('busy', 'Too many requests just now. Wait a minute and try again.');
  if (err instanceof Anthropic.APIConnectionTimeoutError) return k('offline', 'Claude took too long to answer. Try again.');
  if (err instanceof Anthropic.APIConnectionError) return k('offline', "Couldn't reach Claude. Check your connection.");
  if (err instanceof Anthropic.InternalServerError) return k('busy', 'Claude is busy right now. Try again in a minute.');
  if (err instanceof Anthropic.APIError) {
    // e.g. 400 "Your credit balance is too low…": the API's own words are the clearest here.
    const detail = err.error?.error?.message || err.message;
    return k('other', `Claude couldn't do that: ${detail}`);
  }
  return k('other', `Something went wrong: ${err?.message || err}`);
}

/** Runs one Claude call with the user's key; any error comes back in plain language. */
async function withClaude(apiKey, fn) {
  const { Anthropic, client: c } = await client(apiKey);
  try {
    return await fn(c);
  } catch (err) {
    throw explain(err, Anthropic);
  }
}

export const importWithClaude = ({ apiKey, model, url, text, signal, onPhase }) =>
  withClaude(apiKey, (c) => claudeImport({ client: c, url, text, model, signal, onPhase, readPage: (u, sig) => readPage(u, { signal: sig }) }));

/** A saved recipe, tidied and broken into swipe-sized steps. Returns an import payload. */
export const tidyWithClaude = ({ apiKey, model, recipe, signal }) =>
  withClaude(apiKey, (c) => claudeImport({ client: c, text: recipeAsText(recipe), tidy: true, model, signal }));

/** Calories and macros for a saved recipe. Returns a value for recipe.nutrition. */
export const nutritionWithClaude = ({ apiKey, model, recipe, signal }) =>
  withClaude(apiKey, (c) => claudeNutrition({ client: c, recipe, model, signal }));

/** Real photos of a dish, found by Claude on recipe sites. Calls onPhoto as each arrives. */
export const webPhotosWithClaude = ({ apiKey, title, cuisine, signal, onPhoto }) =>
  withClaude(apiKey, (c) => findWebPhotos({ client: c, title, cuisine, signal, onPhoto }));

/**
 * One turn of a chat with Basil (core/assistant.js). Replies stream: onText gets each piece as
 * it's written, so the chat fills in as Basil "speaks".
 */
export const chatWithClaude = ({ apiKey, model, system, messages, handlers, onText, onTool, signal }) =>
  withClaude(apiKey, (c) => runTurn({
    model, system, messages, handlers, onText, onTool, signal,
    call: (params, { signal: sig, onText: say, onSearch }) => {
      const stream = c.beta.messages.stream(params, sig ? { signal: sig } : undefined);
      stream.on('text', say);
      stream.on('streamEvent', (ev) => { if (ev.type === 'content_block_start' && ev.content_block?.type === 'server_tool_use') onSearch(); });
      return stream.finalMessage();
    },
  }));

export { pagePhoto };

/** Checks a key without spending anything (the Models API is free). */
export const checkKey = (apiKey, model) => withClaude(apiKey, async (c) => {
  const m = await c.models.retrieve(CLAUDE_MODELS[model]?.id || CLAUDE_MODELS.best.id);
  return m.display_name || m.id;
});

export { CLAUDE_MODELS };
