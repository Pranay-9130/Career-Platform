import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  JOURNEY_STEPS,
  TOOLS,
  getCompletedSteps,
  getNextStep,
  getStepLink,
} from '../src/constants/journey.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.jsx'), 'utf8');

test('journey has 5 ordered steps with unique ids', () => {
  assert.equal(JOURNEY_STEPS.length, 5);
  assert.deepEqual(JOURNEY_STEPS.map((s) => s.number), [1, 2, 3, 4, 5]);
  assert.equal(new Set(JOURNEY_STEPS.map((s) => s.id)).size, 5);
});

test('every step and tool points at a route registered in App.jsx', () => {
  const routes = [
    ...JOURNEY_STEPS.flatMap((s) => [s.route, s.infoRoute]),
    ...TOOLS.flatMap((t) => [t.route, t.infoRoute]),
  ];
  for (const route of routes) {
    assert.match(appSource, new RegExp(`path="${route.replace(/\//g, '\\/')}"`), `${route} must be a registered route`);
  }
});

test('journey copy has no em or en dashes and no switched-off features', () => {
  const copy = JSON.stringify([JOURNEY_STEPS, TOOLS]);
  assert.doesNotMatch(copy, /[–—]/);
  assert.doesNotMatch(copy, /resume builder/i);
});

test('completed steps are derived from dashboard data', () => {
  assert.deepEqual(getCompletedSteps(), {
    discover: false, learn: false, build: false, prepare: false, apply: false,
  });
  assert.deepEqual(
    getCompletedSteps({ discoveryCompleted: true, projectCount: 2, atsScanned: true }),
    { discover: true, learn: false, build: true, prepare: true, apply: false },
  );
});

test('next step is the first unfinished step, and jobs once everything is done', () => {
  assert.equal(getNextStep({}).id, 'discover');
  assert.equal(getNextStep({ discover: true }).id, 'learn');
  assert.equal(getNextStep({ discover: true, learn: true, build: true }).id, 'prepare');
  assert.equal(
    getNextStep({ discover: true, learn: true, build: true, prepare: true, apply: true }).id,
    'apply',
  );
});

test('signed-out students get explainer links, signed-in students get the tool', () => {
  const learn = JOURNEY_STEPS.find((s) => s.id === 'learn');
  assert.equal(getStepLink(learn, false), '/features/skill-intelligence');
  assert.equal(getStepLink(learn, true), '/skill-intelligence');
});
