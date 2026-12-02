/**
 * Keeps forgot-password and reset-link progress in sessionStorage so a reload
 * does not restart the flow (and hit the resend cooldown), and keeps the reset
 * token out of the address bar.
 */

export const FORGOT_PASSWORD_PROGRESS_KEY = 'forgot_password_progress';
export const RESET_LINK_KEY = 'reset_password_link';
export const PROGRESS_MAX_AGE_MS = 15 * 60 * 1000;

const defaultStorage = () => {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
};

const readJson = (storage, key) => {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeJson = (storage, key, value) => {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: progress simply is not kept.
  }
};

const removeKey = (storage, key) => {
  try {
    storage?.removeItem(key);
  } catch {
    // ignore
  }
};

const EMPTY_PROGRESS = { step: 1, email: '', resetToken: '', cooldown: 0 };

export function loadForgotPasswordProgress(storage = defaultStorage(), now = Date.now()) {
  const saved = readJson(storage, FORGOT_PASSWORD_PROGRESS_KEY);
  if (!saved || typeof saved !== 'object') return { ...EMPTY_PROGRESS };

  if (typeof saved.savedAt !== 'number' || now - saved.savedAt > PROGRESS_MAX_AGE_MS) {
    removeKey(storage, FORGOT_PASSWORD_PROGRESS_KEY);
    return { ...EMPTY_PROGRESS };
  }

  const email = typeof saved.email === 'string' ? saved.email : '';
  const resetToken = typeof saved.resetToken === 'string' ? saved.resetToken : '';
  let step = [1, 2, 3].includes(saved.step) ? saved.step : 1;
  if (step === 3 && !resetToken) step = 2;
  if (step > 1 && !email) step = 1;

  const cooldownUntil = typeof saved.cooldownUntil === 'number' ? saved.cooldownUntil : 0;
  const cooldown = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));

  return { step, email, resetToken: step === 3 ? resetToken : '', cooldown };
}

export function saveForgotPasswordProgress(
  { step, email, resetToken = '', cooldownUntil = 0 },
  storage = defaultStorage(),
  now = Date.now(),
) {
  if (step === 1 && !email) {
    removeKey(storage, FORGOT_PASSWORD_PROGRESS_KEY);
    return;
  }
  writeJson(storage, FORGOT_PASSWORD_PROGRESS_KEY, {
    step,
    email,
    resetToken: step === 3 ? resetToken : '',
    cooldownUntil,
    savedAt: now,
  });
}

export function clearForgotPasswordProgress(storage = defaultStorage()) {
  removeKey(storage, FORGOT_PASSWORD_PROGRESS_KEY);
}

/**
 * Reads token and email from the reset link. When they are in the URL they are
 * saved for this tab so a reload still works after the URL is cleaned.
 *
 * @returns {{ token: string, email: string, cleanSearch: string|null }}
 *   cleanSearch is the query string without token and email, or null when the
 *   URL did not carry them and needs no rewrite.
 */
export function resolveResetLinkParams(search, storage = defaultStorage()) {
  const params = new URLSearchParams(search || '');
  const urlToken = params.get('token') || '';
  const urlEmail = params.get('email') || '';

  if (urlToken || urlEmail) {
    if (urlToken && urlEmail) {
      writeJson(storage, RESET_LINK_KEY, { token: urlToken, email: urlEmail });
    }
    params.delete('token');
    params.delete('email');
    const rest = params.toString();
    return { token: urlToken, email: urlEmail, cleanSearch: rest ? `?${rest}` : '' };
  }

  const saved = readJson(storage, RESET_LINK_KEY);
  return {
    token: typeof saved?.token === 'string' ? saved.token : '',
    email: typeof saved?.email === 'string' ? saved.email : '',
    cleanSearch: null,
  };
}

export function clearResetLinkParams(storage = defaultStorage()) {
  removeKey(storage, RESET_LINK_KEY);
}
