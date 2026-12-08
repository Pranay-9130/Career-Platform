import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { projectService } = await loadService('projectService.js');

test('getProjects keeps only real filters', async () => {
  const calls = recordRequests(() => ({ items: [] }));
  await projectService.getProjects({ search: 'queue', domain: 'All', difficulty: '', tech: 'Redis', page: 1 });
  assert.equal(calls[0].url, '/projects');
  assert.deepEqual(calls[0].params, { search: 'queue', tech: 'Redis', page: 1 });
});

test('project reads hit slug based endpoints', async () => {
  const calls = recordRequests(() => []);
  await projectService.getFacets();
  await projectService.getProjectBySlug('task-queue');
  await projectService.getRelatedProjects('task-queue');
  await projectService.getComments('task-queue');
  await projectService.getMyBookmarks();
  await projectService.getMySubmissions();
  assert.deepEqual(
    calls.map((c) => c.url),
    [
      '/projects/facets',
      '/projects/task-queue',
      '/projects/task-queue/related',
      '/projects/task-queue/comments',
      '/projects/bookmarks/my',
      '/projects/my/submissions',
    ]
  );
});

test('stars, bookmarks and comments use the right verbs', async () => {
  const calls = recordRequests();
  await projectService.toggleBookmark('p1');
  await projectService.toggleStar('p1');
  await projectService.addComment('p1', 'Clean README');
  await projectService.deleteComment('p1', 'c7');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [
      ['post', '/projects/p1/bookmark', undefined],
      ['post', '/projects/p1/star', undefined],
      ['post', '/projects/p1/comments', { body: 'Clean README' }],
      ['delete', '/projects/p1/comments/c7', undefined],
    ]
  );
});

test('create, update and delete send project data', async () => {
  const calls = recordRequests();
  await projectService.createProject({ title: 'Queue', status: 'Draft' });
  await projectService.updateProject('queue', { title: 'Queue v2' });
  await projectService.deleteProject('queue');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [
      ['post', '/projects', { title: 'Queue', status: 'Draft' }],
      ['put', '/projects/queue', { title: 'Queue v2' }],
      ['delete', '/projects/queue', undefined],
    ]
  );
});

test('uploads send FormData and let the browser set the multipart boundary', async () => {
  const calls = recordRequests(() => ({ url: '/uploads/x' }));
  const file = new Blob(['PK'], { type: 'application/zip' });
  await projectService.uploadStandaloneZip(file);
  await projectService.uploadProjectImage(file);
  await projectService.uploadProjectZip('queue', file);
  assert.deepEqual(
    calls.map((c) => c.url),
    ['/projects/upload-zip', '/projects/upload-image', '/projects/queue/upload-zip']
  );
  for (const call of calls) {
    assert.ok(call.data instanceof FormData);
    assert.ok(call.data.get('file'));
    const contentType = call.headers?.['Content-Type'] ?? call.headers?.get?.('Content-Type');
    assert.ok(!contentType || !/^multipart\/form-data$/.test(contentType), `fixed content type: ${contentType}`);
  }
});

test('download link points at the API proxy', () => {
  assert.equal(projectService.getDownloadUrl('queue'), '/api/projects/queue/download');
});
