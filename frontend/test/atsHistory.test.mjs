import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordRequests, loadService } from './support/serviceHarness.mjs';
import {
  atsModeLabel,
  compareAtsRuns,
  describeDelta,
  formatAtsDate,
  sparklinePath,
  trendPoints,
} from '../src/utils/atsHistory.js';

const { resumeService } = await loadService('resumeService.js');
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('history service hits the saved checks endpoints', async () => {
  const calls = recordRequests(() => ({ items: [], total: 0 }));
  await resumeService.getAtsHistory();
  await resumeService.getAtsHistory({ limit: 5, offset: 10, resumeId: 'r1' });
  await resumeService.getAtsHistoryEntry('a1');
  await resumeService.deleteAtsHistoryEntry('a1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.params]),
    [
      ['get', '/resumes/ats-history', { limit: 20, offset: 0 }],
      ['get', '/resumes/ats-history', { limit: 5, offset: 10, resume_id: 'r1' }],
      ['get', '/resumes/ats-history/a1', undefined],
      ['delete', '/resumes/ats-history/a1', undefined],
    ]
  );
});

test('trend points run oldest to newest and skip bad scores', () => {
  const points = trendPoints([
    { id: 'b', score: 70, created_at: '2026-12-05T10:00:00Z' },
    { id: 'x', score: null, created_at: '2026-12-04T10:00:00Z' },
    { id: 'a', score: 55, created_at: '2026-12-01T10:00:00Z' },
  ]);
  assert.deepEqual(points.map((p) => p.id), ['a', 'b']);
});

test('sparkline maps 0 to the bottom and 100 to the top', () => {
  assert.equal(sparklinePath([]), '');
  assert.equal(sparklinePath([{ score: 0 }, { score: 100 }], 100, 50, 0), '0.0,50.0 100.0,0.0');
  assert.equal(sparklinePath([{ score: 50 }], 100, 50, 0), '50.0,25.0');
});

test('compare shows the score change and fixed keywords', () => {
  const result = compareAtsRuns(
    { overall_score: 72, missing_skills: ['AWS'] },
    { overall_score: 60, missing_skills: ['Docker', 'aws'] }
  );
  assert.equal(result.delta, 12);
  assert.deepEqual(result.fixed, ['docker']);
  assert.deepEqual(result.stillMissing, ['aws']);
  assert.equal(compareAtsRuns(null, {}), null);
  assert.match(describeDelta(12), /Up 12 points/);
  assert.match(describeDelta(-3), /Down 3 points/);
  assert.match(describeDelta(0), /Same score/);
});

test('labels and dates are readable', () => {
  assert.equal(atsModeLabel('job_match'), 'Job match');
  assert.equal(atsModeLabel('health_check'), 'Health check');
  assert.equal(atsModeLabel('other'), 'ATS check');
  assert.match(formatAtsDate('2026-12-06T10:00:00Z'), /2026/);
  assert.equal(formatAtsDate('nope'), '');
});

test('ATS page shows the history panel', () => {
  const page = fs.readFileSync(path.join(projectRoot, 'src', 'pages', 'student', 'AtsAnalyzerPage.jsx'), 'utf-8');
  assert.match(page, /<AtsHistoryPanel/);
  const panel = fs.readFileSync(path.join(projectRoot, 'src', 'components', 'ats', 'AtsHistoryPanel.jsx'), 'utf-8');
  assert.match(panel, /resumeService\.getAtsHistory\(/);
  assert.match(panel, /resumeService\.deleteAtsHistoryEntry\(/);
});
