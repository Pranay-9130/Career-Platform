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

export function databaseLabel(db) {
  if (!db?.ok) return { text: 'Not reachable', tone: 'bad' };
  if (!db.migration_current) return { text: `Reachable, migration ${db.migration || 'unknown'} is not the latest`, tone: 'warn' };
  return { text: `Healthy, ${db.latency_ms} ms`, tone: 'good' };
}
