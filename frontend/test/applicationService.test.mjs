import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { applicationService } = await loadService('applicationService.js');

test('getApplications sends only real filters', async () => {
  const calls = recordRequests(() => []);
  await applicationService.getApplications({ status_filter: 'All', search: '', job_id: 'j1' });
  assert.equal(calls[0].url, '/applications');
  assert.deepEqual(calls[0].params, { job_id: 'j1' });
});

test('getApplications forwards the abort signal', async () => {
  const calls = recordRequests(() => []);
  const controller = new AbortController();
  await applicationService.getApplications({ search: 'acme' }, { signal: controller.signal });
  assert.equal(calls[0].signal, controller.signal);
  assert.deepEqual(calls[0].params, { search: 'acme' });
});

test('stats and single application reads', async () => {
  const calls = recordRequests(() => ({ total: 3 }));
  assert.deepEqual(await applicationService.getApplicationStats(), { total: 3 });
  await applicationService.getApplicationById('a1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['get', '/applications/stats'],
      ['get', '/applications/a1'],
    ]
  );
});

test('create, update and delete send the payload to the right place', async () => {
  const calls = recordRequests();
  await applicationService.createApplication({ company_name: 'Acme', position_title: 'Intern' });
  await applicationService.updateApplication('a1', { status: 'Interviewing' });
  await applicationService.deleteApplication('a1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [
      ['post', '/applications', { company_name: 'Acme', position_title: 'Intern' }],
      ['put', '/applications/a1', { status: 'Interviewing' }],
      ['delete', '/applications/a1', undefined],
    ]
  );
});
