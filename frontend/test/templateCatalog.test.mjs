import test from 'node:test';
import assert from 'node:assert/strict';

import { filterByCategory, nextZoom, templateCategories, IMAGE_ZOOM } from '../src/utils/templateCatalog.js';

const list = [
  { id: 'a', badge: 'Technical' },
  { id: 'b', badge: 'technical' },
  { id: 'c', badge: 'Minimal' },
  { id: 'd' },
];

test('categories come from the badge, deduplicated, with All first', () => {
  assert.deepEqual(templateCategories(list), ['All', 'Technical', 'Minimal', 'Professional']);
});

test('filtering by category ignores case and All shows everything', () => {
  assert.deepEqual(filterByCategory(list, 'TECHNICAL').map((t) => t.id), ['a', 'b']);
  assert.equal(filterByCategory(list, 'All').length, 4);
  assert.deepEqual(filterByCategory(list, 'Professional').map((t) => t.id), ['d']);
});

test('zoom steps stay inside the limits', () => {
  assert.equal(nextZoom(1, 1), 1.25);
  assert.equal(nextZoom(IMAGE_ZOOM.max, 1), IMAGE_ZOOM.max);
  assert.equal(nextZoom(IMAGE_ZOOM.min, -1), IMAGE_ZOOM.min);
});
