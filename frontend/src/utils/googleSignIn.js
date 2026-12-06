// Loads Google Identity Services once and reads the public client ID from the API.
export const GOOGLE_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

export function googleClientIdFrom(config) {
  const id = typeof config?.google_client_id === 'string' ? config.google_client_id.trim() : '';
  return id.endsWith('.apps.googleusercontent.com') ? id : '';
}

let scriptPromise = null;

export function loadGoogleScript(doc = globalThis.document, win = globalThis.window) {
  if (win?.google?.accounts?.id) return Promise.resolve(win.google.accounts.id);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    if (!doc) {
      reject(new Error('No document'));
      return;
    }
    const script = doc.createElement('script');
    script.src = GOOGLE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => (win?.google?.accounts?.id ? resolve(win.google.accounts.id) : reject(new Error('Google script loaded without the sign-in API')));
    script.onerror = () => reject(new Error('Google script failed to load'));
    doc.head.appendChild(script);
  }).catch((err) => {
    scriptPromise = null;
    throw err;
  });
  return scriptPromise;
}

// Google renders its button at a fixed pixel width between 200 and 400.
export function googleButtonWidth(containerWidth) {
  const width = Math.floor(Number(containerWidth) || 0);
  return Math.max(200, Math.min(400, width || 320));
}

// The client ID is public. Remembering it lets the button show at once,
// even while the API is still waking up from a cold start.
const CLIENT_ID_KEY = 'aspirepath.googleClientId';

function localStore() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readCachedClientId(storage = localStore()) {
  try {
    return googleClientIdFrom({ google_client_id: storage?.getItem(CLIENT_ID_KEY) });
  } catch {
    return '';
  }
}

export function rememberClientId(clientId, storage = localStore()) {
  try {
    if (clientId) storage?.setItem(CLIENT_ID_KEY, clientId);
  } catch {
    // Storage can be full or blocked; the button still works without it.
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A cold API can take about a minute to answer, longer than one request timeout.
// Retry network errors, timeouts and 5xx; stop on other errors.
export async function fetchGoogleClientId(getConfig, { attempts = 4, delayMs = 3000 } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return googleClientIdFrom(await getConfig());
    } catch (err) {
      const status = err?.response?.status;
      if (status && status < 500) return '';
      if (attempt === attempts) return '';
      await wait(delayMs);
    }
  }
  return '';
}
