export const getDashboardPath = (user) =>
  user?.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard';

// Browsers treat "\" like "/" and ignore tabs and newlines in URLs, so "/\evil.com"
// would leave the site. Only plain same-site paths are allowed.
const UNSAFE_PATH_CHARS = /[\\\u0000-\u001f\u007f]/;

export const getInternalPath = (value, fallback = '') => {
  const path = typeof value === 'string'
    ? value
    : value
      ? `${value.pathname || ''}${value.search || ''}${value.hash || ''}`
      : '';

  if (!path.startsWith('/') || path.startsWith('//') || UNSAFE_PATH_CHARS.test(path)) {
    return fallback;
  }
  return path;
};
