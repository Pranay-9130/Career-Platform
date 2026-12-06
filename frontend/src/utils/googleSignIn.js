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
