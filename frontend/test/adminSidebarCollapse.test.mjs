import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SIDEBAR_COLLAPSED_KEY,
  readSidebarCollapsed,
  writeSidebarCollapsed,
} from '../src/utils/sidebarPreference.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
  };
}

test('collapsed preference defaults to open and survives a reload', () => {
  const storage = memoryStorage();
  assert.equal(readSidebarCollapsed(storage), false);
  writeSidebarCollapsed(storage, true);
  assert.equal(storage.data[SIDEBAR_COLLAPSED_KEY], '1');
  assert.equal(readSidebarCollapsed(storage), true);
  writeSidebarCollapsed(storage, false);
  assert.equal(readSidebarCollapsed(storage), false);
});

test('blocked or missing storage never breaks the layout', () => {
  const throwing = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  assert.equal(readSidebarCollapsed(throwing), false);
  assert.doesNotThrow(() => writeSidebarCollapsed(throwing, true));
  assert.equal(readSidebarCollapsed(null), false);
  assert.doesNotThrow(() => writeSidebarCollapsed(undefined, true));
});

test('admin sidebar has an accessible collapse control and keeps labels for screen readers', () => {
  const src = readFileSync(new URL('../src/layouts/AdminLayout/index.jsx', import.meta.url), 'utf8');
  assert.match(src, /aria-expanded=\{!collapsed\}/);
  assert.match(src, /aria-controls="admin-sidebar-nav"/);
  assert.match(src, /collapsed \? 'Expand sidebar' : 'Collapse sidebar'/);
  // Icons only when collapsed, but the name stays readable and shows as a tooltip.
  const nav = readFileSync(new URL('../src/components/nav/SidebarNav.jsx', import.meta.url), 'utf8');
  assert.match(nav, /title=\{compact \? item\.name : undefined\}/);
  assert.match(nav, /compact \? 'sr-only' : 'min-w-0 flex-1 truncate'/);
  assert.match(src, /compact=\{collapsed\}/);
  assert.match(src, /data-collapsed=\{collapsed \? 'true' : 'false'\}/);
  assert.match(src, /data-\[collapsed=true\]:w-16/);
  // The phone drawer always shows full labels.
  assert.match(src, /compact=\{false\}/);
});
