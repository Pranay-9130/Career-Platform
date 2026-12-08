import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { skillIntelligenceService: svc } = await loadService('skillIntelligenceService.js');

test('target role reads and saves', async () => {
  const calls = recordRequests(() => ({ role: 'Backend Developer' }));
  await svc.getTargetRoles();
  await svc.getTargetRole();
  await svc.setTargetRole({ role: 'Backend Developer' });
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [
      ['get', '/skill-intelligence/roles', undefined],
      ['get', '/skill-intelligence/target-role', undefined],
      ['put', '/skill-intelligence/target-role', { role: 'Backend Developer' }],
    ]
  );
});

test('skills are wrapped in a skills field when added', async () => {
  const calls = recordRequests(() => []);
  await svc.addSkills([{ name: 'Python', level: 'Intermediate' }]);
  await svc.updateSkill('s1', { level: 'Advanced' });
  const deleted = await svc.deleteSkill('s1');
  assert.equal(deleted, undefined);
  assert.deepEqual(calls[0].data, { skills: [{ name: 'Python', level: 'Intermediate' }] });
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['post', '/skill-intelligence/skills'],
      ['put', '/skill-intelligence/skills/s1'],
      ['delete', '/skill-intelligence/skills/s1'],
    ]
  );
});

test('project suggestions only send a target role when one is given', async () => {
  const calls = recordRequests(() => []);
  await svc.getProjectSuggestions('Data Analyst');
  await svc.getProjectSuggestions();
  assert.deepEqual(calls[0].params, { target_role: 'Data Analyst' });
  assert.deepEqual(calls[1].params, {});
});

test('mentor requests default empty values to null', async () => {
  const calls = recordRequests(() => ({ reply: 'ok' }));
  await svc.getAiAdvice('');
  await svc.chatWithMentor({ messages: [{ role: 'user', content: 'Where do I start?' }] });
  assert.deepEqual(calls[0].data, { custom_question: null });
  assert.deepEqual(calls[1].data, {
    messages: [{ role: 'user', content: 'Where do I start?' }],
    session_id: null,
  });
});

test('reassess sends options as query parameters with no body', async () => {
  const calls = recordRequests(() => ({}));
  await svc.reassessCareerFit({ force: true });
  assert.equal(calls[0].method, 'post');
  assert.deepEqual(calls[0].params, { force: true });
  assert.equal(calls[0].data ?? null, null);
});

test('adding skills refreshes the cached dashboard summary', async () => {
  let version = 0;
  const calls = recordRequests((config) =>
    config.url === '/skill-intelligence/dashboard-summary' ? { version } : {}
  );
  assert.deepEqual(await svc.getDashboardSummary(), { version: 0 });
  version = 1;
  assert.deepEqual(await svc.getDashboardSummary(), { version: 0 }, 'second read is served from cache');
  await svc.addSkills([{ name: 'SQL' }]);
  assert.deepEqual(await svc.getDashboardSummary(), { version: 1 });
  assert.equal(calls.filter((c) => c.url === '/skill-intelligence/dashboard-summary').length, 2);
});
