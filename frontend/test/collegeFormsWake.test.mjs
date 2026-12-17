import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('every college form request waits for the API to wake first', () => {
  const source = read('src/services/institutionService.js');
  assert.match(source, /import \{ waitForApi \} from '\.\/apiWarmup'/);
  const lines = source.split(/\r?\n/);
  const sends = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /await api\.(post|put|patch|delete)\(/.test(line));
  assert.ok(sends.length >= 10, 'expected the college form requests');
  for (const { line, index } of sends) {
    assert.match(lines[index - 1], /await waitForApi\(\);/, `no wake wait before: ${line.trim()}`);
  }
});

test('reads do not wait, so the page still loads from cache quickly', () => {
  const source = read('src/services/institutionService.js');
  const lines = source.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (/await api\.get\(/.test(line)) assert.doesNotMatch(lines[index - 1], /waitForApi/);
  });
});

test('a staff request that went through is not shown as failed when the list reload fails', () => {
  const source = read('src/pages/student/MyCollegePage.jsx');
  const start = source.indexOf('function FacultySection');
  const run = source.slice(start, source.indexOf('return (', start));
  const sent = run.indexOf('await action();');
  const reload = run.indexOf('await onChanged();');
  assert.ok(sent > 0 && reload > sent);
  const afterReload = run.slice(reload);
  assert.doesNotMatch(afterReload, /return false/);
  assert.doesNotMatch(afterReload, /Something went wrong/);
});
