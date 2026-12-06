import React, { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import Button from '@/components/common/Button';
import { adminToolsService } from '@/services/adminToolsService';
import { describeAuditDetails, formatAuditTime } from '@/utils/adminEmail';

const PAGE_SIZE = 50;

export default function AdminAuditLogPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [actions, setActions] = useState([]);
  const [action, setAction] = useState('');
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminToolsService.getAuditLog({ action, limit: PAGE_SIZE, offset });
      setItems(data?.items || []);
      setTotal(data?.total || 0);
    } catch {
      setError('Could not load the action log.');
    } finally {
      setLoading(false);
    }
  }, [action, offset]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    adminToolsService.getAuditActions().then(setActions).catch(() => {});
  }, []);

  const pageEnd = Math.min(offset + PAGE_SIZE, total);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <History className="w-5 h-5" />
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Admin action log</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">Every change an admin made, newest first.</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="audit-action" className="sr-only">Filter by action</label>
          <select
            id="audit-action"
            value={action}
            onChange={(e) => { setAction(e.target.value); setOffset(0); }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All actions</option>
            {actions.map((a) => (
              <option key={a.action} value={a.action}>{a.label}</option>
            ))}
          </select>
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={load}>Refresh</Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">When</th>
              <th className="px-4 py-3 font-semibold">Admin</th>
              <th className="px-4 py-3 font-semibold">Action</th>
              <th className="px-4 py-3 font-semibold">Record</th>
              <th className="px-4 py-3 font-semibold">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">Loading...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No admin actions yet.</td></tr>
            ) : (
              items.map((row) => (
                <tr key={row.id} className="align-top">
                  <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatAuditTime(row.created_at)}</td>
                  <td className="px-4 py-3 text-slate-700">{row.admin_email || 'Removed admin'}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{row.label}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 break-all">{row.target_id || ''}</td>
                  <td className="px-4 py-3 text-slate-600">{describeAuditDetails(row.details)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>{offset + 1} to {pageEnd} of {total}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Newer</Button>
            <Button variant="outline" size="sm" disabled={pageEnd >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Older</Button>
          </div>
        </div>
      )}
    </div>
  );
}
