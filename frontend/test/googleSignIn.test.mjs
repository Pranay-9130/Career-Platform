import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GOOGLE_SCRIPT_SRC,
  googleButtonWidth,
  googleClientIdFrom,
  loadGoogleScript,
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
