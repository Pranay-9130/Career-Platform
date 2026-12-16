import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { landingFor } from '../src/utils/campus.js';

test('staff land on the placement dashboard, students on theirs', () => {
  const staff = { faculty: [{ status: 'approved' }] };
  assert.equal(landingFor({ role: 'STUDENT' }, staff), '/placement');
  assert.equal(landingFor({ role: 'STUDENT' }, { faculty: [{ status: 'pending_approval' }] }), '/dashboard');
  assert.equal(landingFor({ role: 'STUDENT' }, null), '/dashboard');
  assert.equal(landingFor({ role: 'ADMIN' }, staff), null);
  assert.match(fs.readFileSync(new URL('../src/pages/auth/LoginPage.jsx', import.meta.url), 'utf8'), /staffLanding/);
});
