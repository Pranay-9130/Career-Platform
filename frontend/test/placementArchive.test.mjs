import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the service archives and restores guides', () => {
  const service = read('../src/services/placementPrepService.js');
  assert.match(service, /api\.post\(`\/admin\/placement-preparation\/materials\/\$\{materialId\}\/archive`\)/);
  assert.match(service, /api\.post\(`\/admin\/placement-preparation\/materials\/\$\{materialId\}\/restore`\)/);
});

test('archived guides stay out of the admin list until asked for', () => {
  const page = read('../src/pages/admin/AdminPlacementPrepPage.jsx');
  // Everything is loaded once and the toggle filters on the page.
  assert.match(page, /adminGetMaterials\(\{ show_archived: true \}\)/);
  assert.match(page, /if \(!showArchived && m\.archived_at\) return false;/);
  assert.match(page, /Show archived/);
  assert.match(page, /\{mat\.archived_at \? \(/);
  // Archiving asks first; restoring does not.
  assert.match(page, /if \(!restoring && !\(await confirm\(/);
  assert.match(page, /\{confirmDialog\}/);
});
