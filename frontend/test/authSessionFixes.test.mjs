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
