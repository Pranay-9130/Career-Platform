// Shared setup for service tests: browser globals, extensionless imports and
// an axios adapter that records every request and answers with canned data.
import { register } from 'node:module';

register('./resolveExtensionless.mjs', import.meta.url);

function makeStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
}

if (typeof globalThis.window === 'undefined') {
  globalThis.localStorage = makeStorage();
  globalThis.sessionStorage = makeStorage();
  globalThis.window = {
    location: { hostname: 'localhost', origin: 'http://localhost', pathname: '/' },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
  };
}

const apiModule = await import('../../src/services/api.js');
export const api = apiModule.default;
export const { clearApiCache } = apiModule;

/**
 * Replace the network with a recorder. `respond(config)` returns the response
 * body for a request (default: `{ ok: true }`).
 */
export function recordRequests(respond = () => ({ ok: true })) {
  const calls = [];
  clearApiCache();
  api.defaults.adapter = async (config) => {
    const data = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    calls.push({
      method: (config.method || 'get').toLowerCase(),
      url: config.url,
      params: config.params,
      data,
      signal: config.signal,
      headers: config.headers,
    });
    return { status: 200, statusText: 'OK', headers: {}, config, data: await respond(config) };
  };
  return calls;
}

export async function loadService(relativePath) {
  return import(new URL(`../../src/services/${relativePath}`, import.meta.url));
}
