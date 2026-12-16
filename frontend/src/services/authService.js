import api, { executeTokenRefresh, clearApiCache } from './api.js';
import { authStorage } from './authStorage.js';
import { isColdStartError, markApiAsleep, waitForApi } from './apiWarmup.js';

let loginPromise = null;

// Sign in waits for a sleeping API to start, and tries once more if the first
// request is lost while it boots. A wrong password or other answer is not retried.
async function signInRequest(send) {
  await waitForApi();
  try {
    return await send();
  } catch (error) {
    if (!isColdStartError(error)) throw error;
    // The server just went away, so an earlier "awake" answer no longer counts.
    markApiAsleep();
    await waitForApi();
    return send();
  }
}

export const authService = {
  getToken: () => authStorage.getToken(),

  setToken: (token, persistent = true) => authStorage.setToken(token, persistent),

  getUser: () => authStorage.getUser(),

  setUser: (user) => authStorage.setUser(user),

  clearAuth: () => {
    authStorage.clear();
    clearApiCache();
  },

  logout: async () => {
    // 1. Instantly wipe client-side auth credentials & cache with zero latency
    authStorage.clear();
    clearApiCache();

    // 2. Dispatch server-side session revocation with keepalive transport guarantee
    try {
      if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
        const base = api.defaults.baseURL || '/api';
        const logoutUrl = base.endsWith('/') ? `${base}auth/logout` : `${base}/auth/logout`;
        await window
          .fetch(logoutUrl, {
            method: 'POST',
            credentials: 'include',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
          })
          .catch(() => api.post('/auth/logout'));
      } else {
        await api.post('/auth/logout');
      }
    } catch (error) {
      console.warn('Logout request completed with notice:', error);
    }
  },

  login: async (credentials, persistent = true) => {
    if (!loginPromise) {
      loginPromise = (async () => {
        const response = await signInRequest(() =>
          api.post('/auth/login', { ...credentials, remember_me: persistent }, { timeout: 25000 }),
        );
        const { access_token, user } = response.data;
        if (access_token && user) authStorage.setSession(access_token, user, persistent);
        return response.data;
      })().finally(() => {
        loginPromise = null;
      });
    }
    return loginPromise;
  },

  /** Signs in with a Google ID token from the "Sign in with Google" button. */
  googleLogin: async (credential) => {
    const response = await signInRequest(() =>
      api.post('/auth/google', { credential }, { timeout: 25000 }),
    );
    const { access_token, user } = response.data;
    if (access_token && user) authStorage.setSession(access_token, user, true);
    return response.data;
  },

  /** Public auth settings, such as the Google client ID. */
  getAuthConfig: async () => {
    const response = await api.get('/auth/config');
    return response.data;
  },

  register: async (userData) => {
    // Wait for a sleeping API, but never resend: a second try would hit "email already registered".
    await waitForApi();
    const response = await api.post('/auth/register', userData);
    const { access_token, user } = response.data;
    if (access_token && user) authStorage.setSession(access_token, user, true);
    return response.data;
  },

  refreshToken: async () => {
    const startedGeneration = authStorage.getGeneration();
    const response = await executeTokenRefresh();
    const { access_token, user } = response.data;
    if (startedGeneration !== authStorage.getGeneration()) {
      throw Object.assign(new Error('Signed out while the session was being restored.'), { signedOut: true });
    }
    if (access_token && user) authStorage.setSession(access_token, user, authStorage.isPersistent());
    return response.data;
  },

  getCurrentUser: async () => {
    const response = await api.get('/auth/me');
    if (response.data) {
      authService.setUser(response.data);
    }
    return response.data;
  },

  forgotPassword: async (email) => {
    const response = await api.post('/auth/forgot-password', { email });
    return response.data;
  },

  verifyResetOtp: async ({ email, otp }) => {
    const response = await api.post('/auth/verify-reset-otp', { email, otp });
    return response.data;
  },

  verifyResetToken: async ({ email, token }) => {
    const response = await api.post('/auth/verify-reset-token', { email, token });
    return response.data;
  },

  resetPassword: async ({ email, reset_token, token, new_password }) => {
    const effectiveToken = reset_token || token;
    const response = await api.post('/auth/reset-password', {
      email,
      reset_token: effectiveToken,
      token: effectiveToken,
      new_password,
    });
    return response.data;
  },

  changePassword: async ({ current_password, new_password }) => {
    const response = await api.post('/auth/change-password', { current_password, new_password });
    return response.data;
  },

  // Body is { password } or, for accounts made with Google, { confirm_email }.
  deleteAccount: async (confirmation) => {
    const response = await api.post('/auth/delete-account', confirmation);
    return response.data;
  },
};

export default authService;
