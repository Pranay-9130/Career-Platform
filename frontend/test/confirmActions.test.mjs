import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('confirm dialog is shared from the common components', () => {
  const index = read('../src/components/common/index.js');
  assert.match(index, /ConfirmDialog, useConfirmDialog \} from '\.\/ConfirmDialog'/);
  const dialog = read('../src/components/common/ConfirmDialog.jsx');
  // Built on the shared modal, with a cancel path and a promise based hook.
  assert.match(dialog, /<Modal\b/);
  assert.match(dialog, /onCancel/);
  assert.match(dialog, /new Promise/);
  // A dialog left open when the page unmounts answers "no" instead of hanging.
  assert.match(dialog, /resolverRef\.current\?\.\(false\)/);
});

test('disabling a user and changing a role ask first', () => {
  const page = read('../src/pages/admin/AdminUsersPage.jsx');
  assert.match(page, /useConfirmDialog\(\)/);
  assert.match(page, /\{confirmDialog\}/);
  const toggle = page.match(/const toggleActive = async[\s\S]*?\n {2}\};/)[0];
  assert.match(toggle, /await confirm\(/);
  const role = page.match(/const changeRole = async[\s\S]*?\n {2}\};/)[0];
  assert.match(role, /await confirm\(/);
  assert.match(page, /onChange=\{\(e\) => changeRole\(account, e\.target\.value\)\}/);
  assert.match(page, /onClick=\{\(\) => toggleActive\(account\)\}/);
});

test('unpublishing from a report asks first', () => {
  const page = read('../src/pages/admin/AdminProjectReportsPage.jsx');
  assert.match(page, /useConfirmDialog\(\)/);
  assert.match(page, /\{confirmDialog\}/);
  const act = page.match(/const act = async[\s\S]*?\n {2}\};/)[0];
  assert.match(act, /action === 'unpublish'[\s\S]*await confirm\(/);
});
