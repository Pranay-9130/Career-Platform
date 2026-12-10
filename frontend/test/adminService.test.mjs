import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { adminService } = await loadService('adminService.js');

test('moderation queue sends a status filter except for All', async () => {
  const calls = recordRequests(() => []);
  await adminService.getModerationQueue();
  await adminService.getModerationQueue('Changes Requested');
  await adminService.getModerationQueue('All');
  assert.deepEqual(
    calls.map((c) => c.params),
    [{ status_filter: 'Submitted' }, { status_filter: 'Changes Requested' }, {}]
  );
});

test('project moderation actions', async () => {
  const calls = recordRequests();
  await adminService.moderateProject('queue', { action: 'approve' });
  await adminService.deleteProject('queue');
  await adminService.clearAllProjects();
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.data]),
    [
      ['post', '/admin/projects/queue/moderate', { action: 'approve' }],
      ['delete', '/admin/projects/queue', undefined],
      ['post', '/admin/projects/clear-all', undefined],
    ]
  );
});

test('job management uses patch for the status toggle', async () => {
  const calls = recordRequests(() => ({ items: [] }));
  await adminService.getJobs({ search: 'intern' });
  await adminService.createJob({ title: 'Intern' });
  await adminService.updateJob('j1', { title: 'Intern II' });
  await adminService.toggleJobStatus('j1');
  await adminService.deleteJob('j1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['get', '/admin/jobs'],
      ['post', '/admin/jobs'],
      ['put', '/admin/jobs/j1'],
      ['patch', '/admin/jobs/j1/toggle-status'],
      ['delete', '/admin/jobs/j1'],
    ]
  );
  assert.deepEqual(calls[0].params, { search: 'intern' });
});

test('stats and students are plain reads', async () => {
  const calls = recordRequests(() => ({ total: 1 }));
  await adminService.getAdminStats();
  await adminService.getStudents({ page: 2 });
  assert.deepEqual(calls.map((c) => c.url), ['/admin/stats', '/admin/students']);
  assert.deepEqual(calls[1].params, { page: 2 });
});

test('template list hides the built-in samples', async () => {
  recordRequests(() => [{ id: 'compact-dense' }, { id: 'custom-1' }, { id: 'template-3' }]);
  assert.deepEqual((await adminService.getTemplates()).map((t) => t.id), ['custom-1']);
});

test('direct upload only sends the extra fields that are set', async () => {
  const calls = recordRequests(() => ({ id: 't1' }));
  const file = new Blob(['%PDF'], { type: 'application/pdf' });
  await adminService.directUploadTemplate(file, { title: 'One page', description: '' });
  const form = calls[0].data;
  assert.equal(calls[0].url, '/admin/templates/direct-upload');
  assert.ok(form.get('file'));
  assert.equal(form.get('title'), 'One page');
  assert.equal(form.get('badge'), null);
  assert.equal(form.get('description'), null);
});

test('template management endpoints', async () => {
  const calls = recordRequests();
  const file = new Blob(['%PDF'], { type: 'application/pdf' });
  await adminService.createTemplate({ title: 'A' });
  await adminService.uploadTemplateFile(file);
  await adminService.updateTemplate('t1', { title: 'B' });
  await adminService.toggleTemplateStatus('t1');
  await adminService.deleteTemplate('t1');
  await adminService.seedDefaultTemplates();
  await adminService.clearAllTemplates();
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['post', '/admin/templates'],
      ['post', '/admin/templates/upload-file'],
      ['put', '/admin/templates/t1'],
      ['patch', '/admin/templates/t1/toggle-status'],
      ['delete', '/admin/templates/t1'],
      ['post', '/admin/templates/seed-defaults'],
      ['post', '/admin/templates/clear-all'],
    ]
  );
});
