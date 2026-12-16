import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('add your college has a route, a link from My college and the email code step', () => {
  assert.match(read('src/App.jsx'), /path="\/register-college" element={<RegisterCollegePage \/>}/);
  assert.match(read('src/pages/student/MyCollegePage.jsx'), /to="\/register-college"/);
  assert.match(read('src/layouts/PlacementLayout/index.jsx'), /to="\/register-college"/);
  const page = read('src/pages/student/RegisterCollegePage.jsx');
  assert.match(page, /import { CodeForm } from '.\/MyCollegePage'/);
  assert.match(page, /validateCollegeRequest/);
});
