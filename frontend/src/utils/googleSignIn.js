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

// Optional build-time copy of the same public ID (VITE_GOOGLE_CLIENT_ID), so a
// first visit shows the button without waiting for a sleeping API.
export function builtInClientId(env = import.meta.env) {
  return googleClientIdFrom({ google_client_id: env?.VITE_GOOGLE_CLIENT_ID });
}

// The ID to draw with straight away: the API's last answer, else the build-time copy.
export function initialClientId(storage = localStore(), env = import.meta.env) {
  return readCachedClientId(storage) || builtInClientId(env);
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

// Draws the button as early as possible. With a known client ID, Google's script
// loads at once; without one it waits for the API. The API stays the source of
// truth: when it answers with a different ID, the button is drawn again with it.
// Returns a function that stops any later drawing (call it on unmount).
export function startGoogleButton({ knownId, fetchClientId, loadScript, draw, onLoading, onUnavailable }) {
  let active = true;
  let drawnId = '';
  let apiId = '';
  const fresh = fetchClientId()
    .catch(() => '')
    .then((id) => {
      apiId = id;
      return id;
    });

  const drawWith = (gsi, clientId) => {
    if (!active || !clientId || clientId === drawnId) return;
    draw(gsi, clientId);
    drawnId = clientId;
  };

  (async () => {
    try {
      const clientId = knownId || (await fresh);
      if (!active) return;
      if (!clientId) {
        onUnavailable();
        return;
      }
      if (!knownId) onLoading();
      const gsi = await loadScript();
      drawWith(gsi, apiId || clientId);
      drawWith(gsi, await fresh);
    } catch {
      // Google sign-in is optional; email and password still work.
      if (active && !drawnId) onUnavailable();
    }
  })();

  return () => {
    active = false;
  };
}
