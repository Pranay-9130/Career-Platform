import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { databaseLabel, errorRate, formatUptime } from '../src/utils/adminMonitoring.js';

test('uptime text', () => {
  assert.equal(formatUptime(59), '0m');
  assert.equal(formatUptime(3 * 3600 + 120), '3h 2m');
  assert.equal(formatUptime(2 * 86400 + 5 * 3600), '2d 5h');
  assert.equal(formatUptime(undefined), '0m');
});

test('error rate and database label', () => {
  assert.equal(errorRate({ requests: 200, server_errors: 3 }), '1.5%');
  assert.equal(errorRate({ requests: 0, server_errors: 0 }), '0%');
  assert.equal(databaseLabel({ ok: false }).tone, 'bad');
  assert.equal(databaseLabel({ ok: true, migration: 'abc', migration_current: false }).tone, 'warn');
  assert.deepEqual(databaseLabel({ ok: true, latency_ms: 4.2, migration_current: true }), { text: 'Healthy, 4.2 ms', tone: 'good' });
});

test('monitoring page is routed and in the nav', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /path="monitoring"/);
  const layout = readFileSync(new URL('../src/layouts/AdminLayout/index.jsx', import.meta.url), 'utf8');
  assert.match(layout, /\/admin\/monitoring/);
});
