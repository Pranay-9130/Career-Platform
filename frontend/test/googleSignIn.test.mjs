import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GOOGLE_SCRIPT_SRC,
  builtInClientId,
  googleButtonWidth,
  googleClientIdFrom,
  initialClientId,
  loadGoogleScript,
  readCachedClientId,
  rememberClientId,
  fetchGoogleClientId,
  startGoogleButton,
} from '../src/utils/googleSignIn.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf-8');

test('client ID is used only when the server sends a real Google web client ID', () => {
  assert.equal(googleClientIdFrom({ google_client_id: ' 123-abc.apps.googleusercontent.com ' }), '123-abc.apps.googleusercontent.com');
  assert.equal(googleClientIdFrom({ google_client_id: '' }), '');
  assert.equal(googleClientIdFrom({ google_client_id: 'not-a-client-id' }), '');
  assert.equal(googleClientIdFrom(null), '');
});

test('button width stays inside the range Google allows', () => {
  assert.equal(googleButtonWidth(0), 320);
  assert.equal(googleButtonWidth(150), 200);
  assert.equal(googleButtonWidth(352.6), 352);
  assert.equal(googleButtonWidth(900), 400);
});

test('the Google script is added once and reused', async () => {
  const added = [];
  const win = {};
  const doc = {
    createElement: () => ({}),
    head: {
      appendChild: (el) => {
        added.push(el);
        win.google = { accounts: { id: { initialize() {} } } };
        el.onload();
      },
    },
  };
  const first = await loadGoogleScript(doc, win);
  const second = await loadGoogleScript(doc, win);
  assert.equal(added.length, 1);
  assert.equal(added[0].src, GOOGLE_SCRIPT_SRC);
  assert.equal(first, second);
});

test('login and register pages show the Google button and use /auth/google', () => {
  assert.match(read('src', 'pages', 'auth', 'LoginPage.jsx'), /<GoogleSignInButton onCredential=\{handleGoogleCredential\}/);
  assert.match(read('src', 'pages', 'auth', 'RegisterPage.jsx'), /<GoogleSignInButton text="signup_with"/);
  const service = read('src', 'services', 'authService.js');
  assert.match(service, /api\.post\('\/auth\/google', \{ credential \}/);
  assert.match(service, /api\.get\('\/auth\/config'\)/);
  assert.match(read('src', 'context', 'AuthContext.jsx'), /loginWithGoogle,/);
});

test('the site security policy allows the Google sign-in script and styles', () => {
  const config = JSON.parse(read('vercel.json'));
  const csp = config.headers
    .flatMap((h) => h.headers)
    .find((h) => h.key === 'Content-Security-Policy').value;
  assert.match(csp, /script-src [^;]*https:\/\/accounts\.google\.com\/gsi\/client/);
  assert.match(csp, /style-src [^;]*https:\/\/accounts\.google\.com\/gsi\/style/);
  assert.match(csp, /frame-src [^;]*https:\/\/accounts\.google\.com/);
  assert.match(csp, /connect-src [^;]*https:\/\/accounts\.google\.com/);
});

test('a remembered client ID is reused so the button shows before the API wakes up', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readCachedClientId(storage), '');
  rememberClientId('123-abc.apps.googleusercontent.com', storage);
  assert.equal(readCachedClientId(storage), '123-abc.apps.googleusercontent.com');
  store.set([...store.keys()][0], 'garbage');
  assert.equal(readCachedClientId(storage), '');
  assert.equal(readCachedClientId(null), '');
});

test('the client ID request is retried while the API is waking up', async () => {
  let calls = 0;
  const getConfig = async () => {
    calls += 1;
    if (calls < 3) throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
    return { google_client_id: '123-abc.apps.googleusercontent.com' };
  };
  const id = await fetchGoogleClientId(getConfig, { attempts: 4, delayMs: 0 });
  assert.equal(id, '123-abc.apps.googleusercontent.com');
  assert.equal(calls, 3);
});

test('the client ID request stops on a client error or when the server has no ID', async () => {
  let calls = 0;
  const notFound = async () => {
    calls += 1;
    throw Object.assign(new Error('nope'), { response: { status: 404 } });
  };
  assert.equal(await fetchGoogleClientId(notFound, { attempts: 4, delayMs: 0 }), '');
  assert.equal(calls, 1);
  assert.equal(await fetchGoogleClientId(async () => ({ google_client_id: '' }), { attempts: 4, delayMs: 0 }), '');
});

const KNOWN = '111-known.apps.googleusercontent.com';
const FROM_API = '222-api.apps.googleusercontent.com';
const GSI = { id: 'gsi' };
const memoryStorage = () => {
  const store = new Map();
  return { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
};
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
// Lets every pending promise step run before the test looks at the result.
const settle = () => new Promise((r) => setImmediate(r));

function recorder(overrides = {}) {
  const events = [];
  const options = {
    knownId: KNOWN,
    fetchClientId: async () => KNOWN,
    loadScript: async () => {
      events.push('script');
      return GSI;
    },
    draw: (gsi, id) => {
      assert.equal(gsi, GSI);
      events.push(`draw ${id}`);
    },
    onLoading: () => events.push('loading'),
    onUnavailable: () => events.push('hidden'),
    ...overrides,
  };
  return { events, options };
}

test('a build-time client ID is used only when it is a real Google web client ID', () => {
  assert.equal(builtInClientId({ VITE_GOOGLE_CLIENT_ID: ` ${KNOWN} ` }), KNOWN);
  assert.equal(builtInClientId({ VITE_GOOGLE_CLIENT_ID: 'not-a-client-id' }), '');
  assert.equal(builtInClientId({}), '');
  assert.equal(builtInClientId(undefined), '');
});

test('the first ID to draw with is the API answer remembered last, then the build-time copy', () => {
  const storage = memoryStorage();
  const env = { VITE_GOOGLE_CLIENT_ID: KNOWN };
  assert.equal(initialClientId(storage, env), KNOWN);
  rememberClientId(FROM_API, storage);
  assert.equal(initialClientId(storage, env), FROM_API);
  assert.equal(initialClientId(null, {}), '');
});

test('with a known client ID the button is drawn while the API is still asleep', async () => {
  const api = deferred();
  const { events, options } = recorder({ fetchClientId: () => api.promise });
  startGoogleButton(options);
  await settle();
  assert.deepEqual(events, ['script', `draw ${KNOWN}`]);
  api.resolve(KNOWN);
  await settle();
  assert.deepEqual(events, ['script', `draw ${KNOWN}`], 'the same ID is not drawn twice');
});

test('the API answer replaces a stale known client ID', async () => {
  const api = deferred();
  const { events, options } = recorder({ fetchClientId: () => api.promise });
  startGoogleButton(options);
  await settle();
  api.resolve(FROM_API);
  await settle();
  assert.deepEqual(events, ['script', `draw ${KNOWN}`, `draw ${FROM_API}`]);
});

test('an API answer that arrives before the script is used for the first drawing', async () => {
  const script = deferred();
  const { events, options } = recorder({ fetchClientId: async () => FROM_API, loadScript: () => script.promise });
  startGoogleButton(options);
  await settle();
  script.resolve(GSI);
  await settle();
  assert.deepEqual(events, [`draw ${FROM_API}`]);
});

test('without a known client ID nothing loads from Google until the API answers', async () => {
  const api = deferred();
  const { events, options } = recorder({ knownId: '', fetchClientId: () => api.promise });
  startGoogleButton(options);
  await settle();
  assert.deepEqual(events, []);
  api.resolve(FROM_API);
  await settle();
  assert.deepEqual(events, ['loading', 'script', `draw ${FROM_API}`]);
});

test('the button hides when there is no client ID or Google cannot load', async () => {
  const noId = recorder({ knownId: '', fetchClientId: async () => '' });
  startGoogleButton(noId.options);
  await settle();
  assert.deepEqual(noId.events, ['hidden']);

  const blocked = recorder({
    loadScript: async () => {
      throw new Error('blocked');
    },
  });
  startGoogleButton(blocked.options);
  await settle();
  assert.deepEqual(blocked.events, ['hidden']);
});

test('a failing API request keeps the known button', async () => {
  const { events, options } = recorder({
    fetchClientId: async () => {
      throw new Error('offline');
    },
  });
  startGoogleButton(options);
  await settle();
  assert.deepEqual(events, ['script', `draw ${KNOWN}`]);
});

test('nothing is drawn after the page leaves', async () => {
  const script = deferred();
  const { events, options } = recorder({ loadScript: () => script.promise });
  const stop = startGoogleButton(options);
  stop();
  script.resolve(GSI);
  await settle();
  assert.deepEqual(events, []);
});

test('the button keeps its place with a placeholder while it loads', () => {
  const src = read('src', 'components', 'auth', 'GoogleSignInButton.jsx');
  assert.match(src, /useState\(initialClientId\)/);
  assert.match(src, /useState\(knownId \? 'loading' : 'hidden'\)/);
  assert.match(src, /status === 'loading' \? \(\s*<div className="absolute inset-0 flex justify-center">\s*<Skeleton /);
  assert.match(src, /startGoogleButton\(\{\s*knownId,/);
});

test('the frontend env example documents the build-time Google client ID', () => {
  assert.match(read('.env.example'), /^VITE_GOOGLE_CLIENT_ID=/m);
});
