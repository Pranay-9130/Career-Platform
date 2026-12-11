import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'src/components/admin/AccountBreakdown.jsx'), 'utf8');

test('breakdown shows "Not tracked" for missing numbers, never a fake 0', async () => {
  const body = src.slice(src.indexOf('export function breakdownValue'), src.indexOf('export default'));
  // eslint-disable-next-line no-new-func
  const breakdownValue = new Function(`${body.replace('export ', '')}; return breakdownValue;`)();
  assert.equal(breakdownValue({ ats_scans: null }, 'ats_scans'), 'Not tracked');
  assert.equal(breakdownValue({}, 'admins'), 'Not tracked');
  assert.equal(breakdownValue({ admins: 0 }, 'admins'), '0');
});

test('dashboard renders the account breakdown', () => {
  const page = fs.readFileSync(path.join(root, 'src/pages/admin/AdminDashboardPage.jsx'), 'utf8');
  assert.match(page, /<AccountBreakdown stats=\{stats\} loading=\{loadingStats\} \/>/);
  for (const key of ['total_users', 'students_only', 'contributors', 'admins', 'active_last_30_days']) assert.ok(src.includes(key));
});
