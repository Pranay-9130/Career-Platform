import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRequests, loadService } from './support/serviceHarness.mjs';

const { notificationService } = await loadService('notificationService.js');

test('lists all notifications by default', async () => {
  const calls = recordRequests(() => []);
  await notificationService.getNotifications();
  assert.equal(calls[0].url, '/notifications');
  assert.deepEqual(calls[0].params, {});
});

test('asks only for unread notifications when requested', async () => {
  const calls = recordRequests(() => []);
  await notificationService.getNotifications(true);
  assert.deepEqual(calls[0].params, { unread_only: true });
});

test('unread count returns the body', async () => {
  recordRequests(() => ({ count: 4 }));
  assert.deepEqual(await notificationService.getUnreadCount(), { count: 4 });
});

test('read, read-all and delete use the right verbs', async () => {
  const calls = recordRequests();
  await notificationService.markAsRead('n1');
  await notificationService.markAllAsRead();
  await notificationService.deleteNotification('n1');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['put', '/notifications/n1/read'],
      ['put', '/notifications/read-all'],
      ['delete', '/notifications/n1'],
    ]
  );
});
