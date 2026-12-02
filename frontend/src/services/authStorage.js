const TOKEN_KEY = 'career_platform_token';
const USER_KEY = 'career_platform_user';
const SESSION_INDICATOR_KEY = 'career_platform_session_active';

const stores = () => [window.localStorage, window.sessionStorage];

// Bumped on every clear() (logout, rejected session). A token refresh that started
// before the bump must not write its result back and silently sign the user in again.
let generation = 0;

const safely = (fallback, operation) => {
  try {
    return operation();
  } catch {
    return fallback;
  }
};

export const isTokenExpired = (token) => {
  if (!token || typeof token !== 'string') return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const parsed = JSON.parse(jsonPayload);
    if (!parsed.exp) return false;
    return parsed.exp * 1000 <= Date.now() + 5000;
  } catch {
    return true;
  }
};

/**
 * Turn a `storage` event (fired when another tab changes localStorage) into what
 * this tab should do: follow a sign-out, follow an account switch, or nothing.
 */
export const readSessionChange = (event, currentToken) => {
  if (event?.key !== null && event?.key !== TOKEN_KEY) return { type: 'ignore' };
  const latest = event.key === null
    ? safely(null, () => window.localStorage.getItem(TOKEN_KEY))
    : event.newValue;
  if (!latest) return { type: 'signed-out' };
  if (latest === currentToken) return { type: 'ignore' };
  const user = safely(null, () => {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  });
  return { type: 'switched', token: latest, user };
};

/**
 * When this tab's refresh is rejected, another tab may already have refreshed the
 * shared session. Returns that newer, unexpired token, or null if there is none.
 */
export const tokenFromOtherTab = (failedToken) => {
  const latest = safely(null, () => authStorage.getToken());
  if (!latest || latest === failedToken || isTokenExpired(latest)) return null;
  return latest;
};

export const authStorage = {
  getToken() {
    return safely(null, () =>
      stores().map((store) => store.getItem(TOKEN_KEY)).find(Boolean) || null
    );
  },

  getUser() {
    return safely(null, () => {
      const raw = stores().map((store) => store.getItem(USER_KEY)).find(Boolean);
      return raw ? JSON.parse(raw) : null;
    });
  },

  hasActiveSessionHint() {
    return safely(false, () =>
      stores().some((store) => Boolean(store.getItem(SESSION_INDICATOR_KEY)))
    );
  },

  // "Keep me signed in" sessions live in localStorage; unticked ones only in
  // sessionStorage, so closing the browser forgets them on a shared computer.
  isPersistent() {
    return safely(true, () =>
      Boolean(window.localStorage.getItem(TOKEN_KEY) || window.localStorage.getItem(SESSION_INDICATOR_KEY))
      || !window.sessionStorage.getItem(SESSION_INDICATOR_KEY)
    );
  },

  setSession(token, user, persistent = true) {
    safely(undefined, () => {
      const target = persistent ? window.localStorage : window.sessionStorage;
      const other = persistent ? window.sessionStorage : window.localStorage;
      other.removeItem(TOKEN_KEY);
      other.removeItem(USER_KEY);
      other.removeItem(SESSION_INDICATOR_KEY);
      target.setItem(TOKEN_KEY, token);
      target.setItem(USER_KEY, JSON.stringify(user));
      target.setItem(SESSION_INDICATOR_KEY, 'true');
    });
  },

  setToken(token, persistent = null) {
    safely(undefined, () => {
      const usePersistent = persistent ?? authStorage.isPersistent();
      const target = usePersistent ? window.localStorage : window.sessionStorage;
      const other = usePersistent ? window.sessionStorage : window.localStorage;
      other.removeItem(TOKEN_KEY);
      other.removeItem(SESSION_INDICATOR_KEY);
      if (token) {
        target.setItem(TOKEN_KEY, token);
        target.setItem(SESSION_INDICATOR_KEY, 'true');
      } else {
        target.removeItem(TOKEN_KEY);
      }
    });
  },

  setUser(user) {
    safely(undefined, () => {
      const target = window.localStorage.getItem(TOKEN_KEY)
        ? window.localStorage
        : window.sessionStorage;
      if (user) target.setItem(USER_KEY, JSON.stringify(user));
      else stores().forEach((store) => store.removeItem(USER_KEY));
    });
  },

  getGeneration() {
    return generation;
  },

  bumpGeneration() {
    generation += 1;
  },

  /** Store a refreshed token only if no logout happened since the refresh began. */
  storeRefreshResult(token, user, startedGeneration) {
    if (startedGeneration !== generation) return false;
    authStorage.setToken(token);
    if (user) authStorage.setUser(user);
    return true;
  },

  clear() {
    generation += 1;
    safely(undefined, () => {
      stores().forEach((store) => {
        store.removeItem(TOKEN_KEY);
        store.removeItem(USER_KEY);
        store.removeItem(SESSION_INDICATOR_KEY);
      });
    });
  },
};

