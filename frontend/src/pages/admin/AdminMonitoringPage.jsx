import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/common';
import api from '@/services/api';
import { databaseLabel, emailLabel, errorRate, formatUptime } from '@/utils/adminMonitoring';

const TONES = { good: 'text-emerald-700', warn: 'text-amber-700', bad: 'text-red-600' };

function Stat({ label, value, tone, detail }) {
  return (
    <div className="min-w-0 bg-white rounded-2xl border border-slate-200 p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 break-words text-lg font-semibold leading-snug ${tone ? TONES[tone] : 'text-slate-900'}`}>{value}</p>
      {detail && <p className="mt-0.5 break-words text-xs text-slate-500">{detail}</p>}
    </div>
  );
}

function RequestTable({ title, rows, empty }) {
  return (
    <section className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
      <h2 className="text-sm font-semibold text-slate-700 px-4 pt-4">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 px-4 py-4">{empty}</p>
      ) : (
        <table className="min-w-full text-xs mt-2">
          <thead className="text-left text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-2">Time</th>
              <th scope="col" className="px-4 py-2">Request</th>
              <th scope="col" className="px-4 py-2 text-right">Status</th>
              <th scope="col" className="px-4 py-2 text-right">Time taken</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, index) => (
              <tr key={`${row.at}-${index}`}>
                <td className="px-4 py-2 text-slate-600 whitespace-nowrap">{new Date(row.at).toLocaleString()}</td>
                <td className="px-4 py-2 font-mono text-slate-800">{row.method} {row.route}</td>
                <td className="px-4 py-2 text-right tabular-nums">{row.status}</td>
                <td className="px-4 py-2 text-right tabular-nums">{row.duration_ms} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function AdminMonitoringPage() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setReport((await api.get('/admin/monitoring')).data);
    } catch {
      setError('Could not reach the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const db = databaseLabel(report?.database);
  const mail = emailLabel(report?.email);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Monitoring</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">Counts cover this server process and reset when it restarts.</p>
        </div>
        <Button variant="outline" size="sm" leftIcon={RefreshCw} isLoading={loading} onClick={load}>Refresh</Button>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {report ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <Stat label="Database" value={db.text} detail={db.detail} tone={db.tone} />
            <Stat label="Email" value={mail.text} detail={mail.detail} tone={mail.tone} />
            <Stat label="Up for" value={formatUptime(report.uptime_seconds)} />
            <Stat label="Requests" value={report.requests.toLocaleString('en-IN')} />
            <Stat label="Server errors" value={`${report.server_errors} (${errorRate(report)})`} tone={report.server_errors ? 'warn' : undefined} />
            <Stat label="Environment" value={report.environment} />
          </div>
          {report.email?.problem && (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              Email codes and password resets are not reaching students. {report.email.problem}
            </p>
          )}
          <RequestTable title="Recent server errors" rows={report.recent_errors} empty="No server errors since the last restart." />
          <RequestTable title="Slow requests (over 500 ms)" rows={report.recent_slow} empty="No slow requests since the last restart." />
        </>
      ) : null}
    </div>
  );
}
