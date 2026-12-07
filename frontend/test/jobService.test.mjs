import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { jobService } = await loadService('jobService.js');

test('getJobs drops empty and "All" filters before calling the API', async () => {
  const calls = recordRequests(() => ({ items: [], total: 0 }));
  await jobService.getJobs({
    search: 'react',
    domain: 'All',
    job_type: '',
    work_mode: null,
    experience_level: undefined,
    featured_only: false,
    page: 2,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/jobs');
  assert.deepEqual(calls[0].params, { search: 'react', featured_only: false, page: 2 });
});

test('getJobs returns the response body', async () => {
  recordRequests(() => ({ items: [{ id: 'j1' }], total: 1 }));
  assert.deepEqual(await jobService.getJobs(), { items: [{ id: 'j1' }], total: 1 });
});

test('job reads hit the right endpoints', async () => {
  const calls = recordRequests();
  await jobService.getJobFacets();
  await jobService.getJobById('abc');
  await jobService.getMySavedJobs();
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['get', '/jobs/facets'],
      ['get', '/jobs/abc'],
      ['get', '/jobs/bookmarks/my'],
    ]
  );
});

test('admin job writes use POST, PUT and DELETE with the payload', async () => {
  const calls = recordRequests();
  await jobService.createJob({ title: 'Intern' });
  await jobService.updateJob('j9', { title: 'Senior Intern' });
  await jobService.deleteJob('j9');
  await jobService.toggleJobBookmark('j9');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [
      ['post', '/jobs', { title: 'Intern' }],
      ['put', '/jobs/j9', { title: 'Senior Intern' }],
      ['delete', '/jobs/j9', undefined],
      ['post', '/jobs/j9/bookmark', undefined],
    ]
  );
});
