export function formatUptime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function errorRate(report) {
  if (!report?.requests) return '0%';
  return `${((report.server_errors / report.requests) * 100).toFixed(1)}%`;
}

// text is the short status for the card; detail is the line under it.
export function databaseLabel(db) {
  if (!db?.ok) return { text: 'Not reachable', detail: 'The server cannot reach the database.', tone: 'bad' };
  if (!db.migration_current) return { text: 'Needs migration', detail: `On ${db.migration || 'an unknown version'}, not the latest`, tone: 'warn' };
  return { text: 'Healthy', detail: `${db.latency_ms} ms to answer`, tone: 'good' };
}

// Email card: can codes and password resets reach any address?
export function emailLabel(email) {
  if (!email) return { text: 'Unknown', detail: '', tone: undefined };
  if (!email.ok) return { text: 'Not delivering', detail: email.sender || email.provider, tone: 'bad' };
  return { text: 'Working', detail: email.sender || email.provider, tone: 'good' };
}
