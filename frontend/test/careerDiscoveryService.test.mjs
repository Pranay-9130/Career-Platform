import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { careerDiscoveryService } = await loadService('careerDiscoveryService.js');

test('status and summary are plain reads', async () => {
  const calls = recordRequests(() => ({ status: 'not_started' }));
  assert.deepEqual(await careerDiscoveryService.getStatus(), { status: 'not_started' });
  await careerDiscoveryService.getSummary();
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['get', '/career-discovery'],
      ['get', '/career-discovery/summary'],
    ]
  );
});

test('progress is posted as given', async () => {
  const calls = recordRequests();
  const payload = { step: 3, interests: ['Web'], skill_level: 'Beginner' };
  await careerDiscoveryService.saveProgress(payload);
  assert.equal(calls[0].url, '/career-discovery/save-progress');
  assert.deepEqual(calls[0].data, payload);
});

test('a single answer uses the API field names', async () => {
  const calls = recordRequests();
  await careerDiscoveryService.saveAnswer('q2', 'B');
  assert.equal(calls[0].url, '/career-discovery/save-answer');
  assert.deepEqual(calls[0].data, { question_id: 'q2', answer_option: 'B' });
});

test('assessment answers are wrapped in an answers field', async () => {
  const calls = recordRequests(() => ({ recommendations: [] }));
  const answers = [{ question_id: 'q1', answer_option: 'A' }];
  await careerDiscoveryService.submitAssessment(answers);
  assert.equal(calls[0].url, '/career-discovery/submit-assessment');
  assert.deepEqual(calls[0].data, { answers });
});

test('roadmap stage updates send the stage id and status', async () => {
  const calls = recordRequests();
  await careerDiscoveryService.updateRoadmapStage('stage-1', 'completed');
  assert.equal(calls[0].url, '/career-discovery/update-roadmap');
  assert.deepEqual(calls[0].data, { stage_id: 'stage-1', status: 'completed' });
});

test('generate and reset actions are posts with no body', async () => {
  const calls = recordRequests();
  await careerDiscoveryService.generateAssessment();
  await careerDiscoveryService.generateRoadmap();
  await careerDiscoveryService.resetDiscovery();
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data ?? null]),
    [
      ['post', '/career-discovery/generate-assessment', null],
      ['post', '/career-discovery/generate-roadmap', null],
      ['post', '/career-discovery/reset', null],
    ]
  );
});
