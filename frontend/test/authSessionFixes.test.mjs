import test from 'node:test';
import assert from 'node:assert/strict';

const makeStore = () => {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => map.set(key, String(val)),
    removeItem: (key) => map.delete(key),
  };
};

const freshWindow = () => {
  global.window = { localStorage: makeStore(), sessionStorage: makeStore() };
  return global.window;
};

const { authStorage } = await import('../src/services/authStorage.js');

test('unticked "keep me signed in" leaves nothing in localStorage', () => {
  const w = freshWindow();
  authStorage.setSession('tok-1', { id: 'u1' }, false);
  assert.equal(w.localStorage.map.size, 0);
  assert.equal(authStorage.getToken(), 'tok-1');
  assert.equal(authStorage.hasActiveSessionHint(), true);
  assert.equal(authStorage.isPersistent(), false);
});

test('a token refresh keeps a non-persistent session non-persistent', () => {
  const w = freshWindow();
  authStorage.setSession('tok-1', { id: 'u1' }, false);
  authStorage.setToken('tok-2');
  assert.equal(w.localStorage.map.size, 0);
  assert.equal(authStorage.getToken(), 'tok-2');
});

test('a persistent session stays in localStorage', () => {
  const w = freshWindow();
  authStorage.setSession('tok-1', { id: 'u1' }, true);
  authStorage.setToken('tok-2');
  assert.equal(w.localStorage.getItem('career_platform_token'), 'tok-2');
  assert.equal(authStorage.isPersistent(), true);
});

test('clear removes the session hint from both stores', () => {
  freshWindow();
  authStorage.setSession('tok-1', { id: 'u1' }, false);
  authStorage.clear();
  assert.equal(authStorage.hasActiveSessionHint(), false);
  assert.equal(authStorage.getToken(), null);
});

test('clear() moves the session generation forward so late refreshes can be ignored', () => {
  freshWindow();
  authStorage.setSession('tok-1', { id: 'u1' }, true);
  const before = authStorage.getGeneration();
  authStorage.clear();
  assert.notEqual(authStorage.getGeneration(), before);
});

test('storing a late refresh result after logout is refused', () => {
  freshWindow();
  authStorage.setSession('tok-1', { id: 'u1' }, true);
  const generation = authStorage.getGeneration();
  authStorage.clear(); // user clicked Logout while the refresh was in flight
  const stored = authStorage.storeRefreshResult('tok-late', { id: 'u1' }, generation);
  assert.equal(stored, false);
  assert.equal(authStorage.getToken(), null);
  assert.equal(authStorage.hasActiveSessionHint(), false);
});

test('storing a refresh result in the same session works', () => {
  freshWindow();
  authStorage.setSession('tok-1', { id: 'u1' }, false);
  const stored = authStorage.storeRefreshResult('tok-2', { id: 'u1' }, authStorage.getGeneration());
  assert.equal(stored, true);
  assert.equal(authStorage.getToken(), 'tok-2');
  assert.equal(authStorage.isPersistent(), false);
});

const { readSessionChange } = await import('../src/services/authStorage.js');

test('another tab logging out is seen as a sign-out here', () => {
  freshWindow();
  const change = readSessionChange({ key: 'career_platform_token', newValue: null }, 'tok-mine');
  assert.equal(change.type, 'signed-out');
});

test('another tab signing in as someone else switches this tab too', () => {
  const w = freshWindow();
  w.localStorage.setItem('career_platform_token', 'tok-other');
  w.localStorage.setItem('career_platform_user', JSON.stringify({ id: 'u2' }));
  const change = readSessionChange({ key: 'career_platform_token', newValue: 'tok-other' }, 'tok-mine');
  assert.equal(change.type, 'switched');
  assert.equal(change.token, 'tok-other');
  assert.deepEqual(change.user, { id: 'u2' });
});

test('unrelated storage keys and our own token are ignored', () => {
  freshWindow();
  assert.equal(readSessionChange({ key: 'theme', newValue: 'dark' }, 'tok').type, 'ignore');
  assert.equal(readSessionChange({ key: 'career_platform_token', newValue: 'tok' }, 'tok').type, 'ignore');
});

test('storage cleared entirely in another tab counts as sign-out', () => {
  freshWindow();
  assert.equal(readSessionChange({ key: null, newValue: null }, 'tok').type, 'signed-out');
});

const { tokenFromOtherTab } = await import('../src/services/authStorage.js');

const fakeJwt = (secondsFromNow) => {
  const body = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsFromNow })).toString('base64url');
  return `h.${body}.s`;
};

test('a fresh token saved by another tab is reused instead of signing out', () => {
  freshWindow();
  global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
  const fresh = fakeJwt(600);
  authStorage.setSession(fresh, { id: 'u1' }, true);
  assert.equal(tokenFromOtherTab('tok-old'), fresh);
});

test('no other-tab token when storage still holds the token that failed or an expired one', () => {
  freshWindow();
  global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
  const expired = fakeJwt(-60);
  authStorage.setSession(expired, { id: 'u1' }, true);
  assert.equal(tokenFromOtherTab('tok-old'), null);
  assert.equal(tokenFromOtherTab(expired), null);
});
