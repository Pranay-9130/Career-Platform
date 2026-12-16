import api from './api.js';

// The API runs on a host that sleeps when idle and needs up to a minute to start.
// Sign in waits for it here instead of failing on the first slow request.
const ATTEMPT_TIMEOUT_MS = 25000;
const PAUSE_MS = 2000;
const DEFAULT_DEADLINE_MS = 75000;
const AWAKE_FOR_MS = 60000;

let pending = null;
let awakeUntil = 0;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** True for errors a sleeping or starting server gives: timeouts, lost connections, 502 to 504. */
export function isColdStartError(error) {
  const status = error?.response?.status;
  if (status) return status === 502 || status === 503 || status === 504;
  const message = typeof error?.message === 'string' ? error.message.toLowerCase() : '';
  return (
    error?.code === 'ECONNABORTED' ||
    error?.code === 'ETIMEDOUT' ||
    error?.code === 'ERR_NETWORK' ||
    message.includes('timeout') ||
    message.includes('network error')
  );
}

/**
 * Resolves true once the API answers its health check, or false after the deadline.
 * Callers share one check, and a server that answered in the last minute is not asked again.
 */
export function waitForApi({ sleep = wait, now = Date.now, deadlineMs = DEFAULT_DEADLINE_MS } = {}) {
  if (now() < awakeUntil) return Promise.resolve(true);
  if (pending) return pending;
  const deadline = now() + deadlineMs;
  pending = (async () => {
    while (now() < deadline) {
      try {
        await api.get('/health', { timeout: ATTEMPT_TIMEOUT_MS, _skipCache: true });
        awakeUntil = now() + AWAKE_FOR_MS;
        return true;
      } catch (error) {
        if (!isColdStartError(error)) return false;
        await sleep(PAUSE_MS);
      }
    }
    return false;
  })().finally(() => {
    pending = null;
  });
  return pending;
}

/** Forget that the API was awake, so the next wait checks health again. */
export function markApiAsleep() {
  awakeUntil = 0;
}

/** Starts waking the API without waiting for it. */
export function warmUpApi() {
  void waitForApi();
}

/** Test hook. */
export function resetApiWarmup() {
  pending = null;
  awakeUntil = 0;
}
