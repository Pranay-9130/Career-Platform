import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prefetchOnIdle } from '../src/utils/prefetch.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => fs.readFileSync(path.join(projectRoot, 'src', ...parts), 'utf8');

test('App loads every lazy page through the shared page import map', () => {
  const app = read('App.jsx');
  assert.doesNotMatch(app, /import\('\.\/pages\//, 'page imports must live in routes/pageImports.js');
  const imports = read('routes', 'pageImports.js');
  const names = [...app.matchAll(/const (\w+) = lazyWithRetry\((\w+)\.(\w+)\)/g)];
  assert.ok(names.length >= 35, 'expected the lazy pages to use the import map');
  for (const [, name, , key] of names) {
    assert.equal(name, key);
    assert.match(imports, new RegExp(`\\b${key}: \\(\\) => import\\(`), `${key} missing in pageImports.js`);
  }
});

for (const [layout, group] of [
  ['StudentLayout', 'studentPageImports'],
  ['AdminLayout', 'adminPageImports'],
  ['PublicLayout', 'publicPageImports'],
]) {
  test(`${layout} preloads its pages and shows a skeleton per page`, () => {
    const src = read('layouts', layout, 'index.jsx');
    assert.match(src, new RegExp(`prefetchOnIdle\\(${group}\\)`));
    // A page restarts (and shows its skeleton) only when a different page opens.
    assert.match(src, /<Suspense key=\{(location\.pathname|getPageKey\(location\.pathname\))\} fallback=\{<PageSkeleton( padded)? \/>\}>/);
  });
}

test('prefetchOnIdle runs every importer once and ignores failures', async () => {
  const calls = [];
  const scheduled = [];
  prefetchOnIdle(
    { a: () => { calls.push('a'); return Promise.resolve(); }, b: () => { calls.push('b'); return Promise.reject(new Error('offline')); } },
    { schedule: (fn) => scheduled.push(fn), connection: {} },
  );
  assert.equal(calls.length, 0, 'nothing loads before the idle callback');
  scheduled[0]();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, ['a', 'b']);
});

test('prefetchOnIdle skips preloading when the user asked to save data', () => {
  const scheduled = [];
  prefetchOnIdle({ a: () => Promise.resolve() }, { schedule: (fn) => scheduled.push(fn), connection: { saveData: true } });
  assert.equal(scheduled.length, 0);
});
