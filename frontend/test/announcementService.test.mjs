import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { announcementService } = await loadService('announcementService.js');

test('students read active announcements', async () => {
  const calls = recordRequests(() => [{ id: 'a1' }]);
  assert.deepEqual(await announcementService.getActiveAnnouncements(), [{ id: 'a1' }]);
  assert.deepEqual([calls[0].method, calls[0].url], ['get', '/announcements/active']);
});

test('tracking posts the status for one announcement', async () => {
  const calls = recordRequests();
  await announcementService.trackAnnouncement('a1', 'DISMISSED');
  assert.equal(calls[0].method, 'post');
  assert.equal(calls[0].url, '/announcements/a1/track');
  assert.deepEqual(calls[0].data, { status: 'DISMISSED' });
});

test('admin list, create, update and delete hit the admin routes', async () => {
  const calls = recordRequests();
  const payload = { title: 'New tool', is_published: true };
  await announcementService.getAdminAnnouncements();
  await announcementService.createAnnouncement(payload);
  await announcementService.updateAnnouncement('a1', payload);
  await announcementService.deleteAnnouncement('a1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['get', '/admin/announcements'],
      ['post', '/admin/announcements'],
      ['put', '/admin/announcements/a1'],
      ['delete', '/admin/announcements/a1'],
    ]
  );
  assert.deepEqual(calls[1].data, payload);
  assert.deepEqual(calls[2].data, payload);
});
