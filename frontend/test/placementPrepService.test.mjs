import test from 'node:test';
import assert from 'node:assert/strict';
import { api, recordRequests, loadService } from './support/serviceHarness.mjs';

const { placementPrepService } = await loadService('placementPrepService.js');

test('role slugs are encoded in student URLs', async () => {
  const calls = recordRequests(() => ({}));
  await placementPrepService.getRoles();
  await placementPrepService.getRoleBySlug('c++ developer');
  await placementPrepService.getRoleMaterials('c++ developer', { topic: 'oops', search: 'pointers' });
  assert.deepEqual(
    calls.map((c) => c.url),
    [
      '/placement-preparation/roles',
      '/placement-preparation/roles/c%2B%2B%20developer',
      '/placement-preparation/roles/c%2B%2B%20developer/materials',
    ]
  );
  assert.deepEqual(calls[2].params, { topic: 'oops', search: 'pointers' });
});

test('preview and download links point at the API proxy', () => {
  assert.equal(placementPrepService.getPreviewUrl('m1'), '/api/placement-preparation/materials/m1/preview');
  assert.equal(placementPrepService.getDownloadUrl('m1'), '/api/placement-preparation/materials/m1/download');
});

test('admin role and topic changes use the admin routes', async () => {
  const calls = recordRequests();
  await placementPrepService.adminGetRoles();
  await placementPrepService.adminCreateRole({ name: 'Data Analyst' });
  await placementPrepService.adminUpdateRole('r1', { name: 'Data Analyst' });
  await placementPrepService.adminDeleteRole('r1');
  await placementPrepService.adminCreateTopic('r1', { name: 'SQL' });
  await placementPrepService.adminUpdateTopic('t1', { name: 'SQL' });
  await placementPrepService.adminDeleteTopic('t1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['get', '/admin/placement-preparation/roles'],
      ['post', '/admin/placement-preparation/roles'],
      ['put', '/admin/placement-preparation/roles/r1'],
      ['delete', '/admin/placement-preparation/roles/r1'],
      ['post', '/admin/placement-preparation/roles/r1/topics'],
      ['put', '/admin/placement-preparation/topics/t1'],
      ['delete', '/admin/placement-preparation/topics/t1'],
    ]
  );
});

test('material uploads report whole percent progress', async () => {
  const calls = recordRequests(() => ({ id: 'm1' }));
  const adapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    config.onUploadProgress({ loaded: 1, total: 3 });
    config.onUploadProgress({ loaded: 3, total: 3 });
    config.onUploadProgress({ loaded: 5 });
    return adapter(config);
  };
  const seen = [];
  const body = await placementPrepService.adminUploadMaterial({}, (p) => seen.push(p));
  assert.deepEqual(body, { id: 'm1' });
  assert.deepEqual(seen, [33, 100]);
  assert.equal(calls[0].url, '/admin/placement-preparation/materials/upload');
});

test('uploads without a progress callback still succeed', async () => {
  recordRequests(() => ({ id: 'm2' }));
  const adapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    config.onUploadProgress({ loaded: 1, total: 2 });
    return adapter(config);
  };
  assert.deepEqual(await placementPrepService.adminUploadMaterial({}), { id: 'm2' });
});

test('replace and delete material use the material id', async () => {
  const calls = recordRequests();
  await placementPrepService.adminGetMaterials({ role_id: 'r1' });
  await placementPrepService.adminUpdateMaterial('m1', { title: 'Joins' });
  await placementPrepService.adminReplaceMaterialPdf('m1', {});
  await placementPrepService.adminDeleteMaterial('m1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['get', '/admin/placement-preparation/materials'],
      ['put', '/admin/placement-preparation/materials/m1'],
      ['post', '/admin/placement-preparation/materials/m1/replace'],
      ['delete', '/admin/placement-preparation/materials/m1'],
    ]
  );
  assert.deepEqual(calls[0].params, { role_id: 'r1' });
});
