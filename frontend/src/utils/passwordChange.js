// Checks the change-password form before it is sent. Returns a message or null.
export const MIN_PASSWORD_LENGTH = 8;

export function validatePasswordChange({ current = '', next = '', confirm = '' }) {
  if (!current) return 'Enter your current password.';
  if (next.length < MIN_PASSWORD_LENGTH) {
    return `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (next.length > 128) return 'New password must be 128 characters or fewer.';
  if (next === current) return 'New password must be different from the current one.';
  if (next !== confirm) return 'The two new passwords do not match.';
  return null;
}
