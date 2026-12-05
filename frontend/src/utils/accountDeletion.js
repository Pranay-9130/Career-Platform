// Delete-account form checks and the one-time "deletion cancelled" notice after sign-in.
export const DELETE_CONFIRM_WORD = 'DELETE';
const CANCELLED_KEY = 'aspirepath:deletion-cancelled';
const SCHEDULED_KEY = 'aspirepath:deletion-scheduled';

export function validateDeleteAccount({ useEmail = false, secret = '', typed = '' }) {
  if (!secret.trim()) {
    return useEmail ? 'Enter your account email.' : 'Enter your password.';
  }
  if (typed.trim().toUpperCase() !== DELETE_CONFIRM_WORD) {
    return `Type ${DELETE_CONFIRM_WORD} to confirm.`;
  }
  return null;
}

export function deleteAccountPayload({ useEmail = false, secret = '' }) {
  return useEmail ? { confirm_email: secret.trim() } : { password: secret };
}

export function formatDeletionDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function deletionScheduledMessage(when) {
  return when
    ? `Your account will be deleted on ${when}. Sign in before then if you change your mind.`
    : 'Your account will be deleted in 30 days. Sign in before then if you change your mind.';
}

// One-time notices live in sessionStorage. Router state is not used because the
// route guard's own redirect to /login replaces it when the session ends. Pages
// read them during render and clear them in an effect: React StrictMode runs
// state initializers twice, so removing on read would lose the notice.
function readNotice(key, storage) {
  try {
    return storage?.getItem(key) || null;
  } catch {
    return null;
  }
}

function clearNotice(key, storage) {
  try {
    storage?.removeItem(key);
  } catch {
    // Storage can be blocked; nothing to clear.
  }
}

export function markDeletionScheduled(when, storage = globalThis.sessionStorage) {
  try {
    storage?.setItem(SCHEDULED_KEY, deletionScheduledMessage(when));
  } catch {
    // Storage can be blocked; the notice is optional.
  }
}

export const peekDeletionScheduled = (storage = globalThis.sessionStorage) => readNotice(SCHEDULED_KEY, storage);
export const clearDeletionScheduled = (storage = globalThis.sessionStorage) => clearNotice(SCHEDULED_KEY, storage);

export function markDeletionCancelled(storage = globalThis.sessionStorage) {
  try {
    storage?.setItem(CANCELLED_KEY, '1');
  } catch {
    // Storage can be blocked; the notice is optional.
  }
}

export const peekDeletionCancelled = (storage = globalThis.sessionStorage) => readNotice(CANCELLED_KEY, storage) === '1';
export const clearDeletionCancelled = (storage = globalThis.sessionStorage) => clearNotice(CANCELLED_KEY, storage);
