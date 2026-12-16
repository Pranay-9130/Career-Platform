import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import Button from '@/components/common/Button';
import { useConfirmDialog } from '@/components/common/ConfirmDialog';
import { projectReportService } from '@/services/projectReportService';
import { REPORT_QUEUES, reasonLabel, reportErrorMessage } from '@/utils/projectReports';

const formatDate = (value) => (value ? new Date(value).toLocaleDateString() : '');

export default function AdminProjectReportsPage() {
  const { confirm, confirmDialog } = useConfirmDialog();
  const [queue, setQueue] = useState('open');
  const [page, setPage] = useState({ items: [], total: 0 });
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      setPage(await projectReportService.list(queue));
    } catch {
      setError('Could not load reports.');
    } finally {
      setLoading(false);
    }
  }, [queue]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (report, action) => {
    if (action === 'unpublish') {
      const ok = await confirm({
        title: 'Unpublish this project?',
        message: 'It leaves the showcase right away and the owner is told the report reason. You can publish it again from Live Projects.',
        confirmLabel: 'Unpublish',
      });
      if (!ok) return;
    }
    setBusyId(report.id);
    setError('');
    try {
      await projectReportService.resolve(report.id, action, notes[report.id]);
      await load();
    } catch (err) {
      setError(reportErrorMessage(err, 'Could not update the report.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Project reports</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">Projects students flagged as copied, broken or unsafe.</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="report-queue" className="sr-only">Show reports</label>
          <select id="report-queue" value={queue} onChange={(e) => setQueue(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
            {REPORT_QUEUES.map((q) => <option key={q.value} value={q.value}>{q.label}</option>)}
          </select>
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={load}>Refresh</Button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-sm text-slate-500">Loading reports...</p>
      ) : page.items.length === 0 ? (
        <p className="text-sm text-slate-500">No reports here.</p>
      ) : (
        <ul className="space-y-3">
          {page.items.map((report) => {
            const open = report.status === 'open';
            return (
              <li key={report.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <Link to={`/projects/${report.project_slug}`} className="text-sm font-semibold text-slate-900 hover:text-blue-700">
                      {report.project_title}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {reasonLabel(report.reason)} · reported {formatDate(report.created_at)} · project is {report.project_status}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-slate-600 capitalize">{report.status}</span>
                </div>
                {report.details ? <p className="text-sm text-slate-700 whitespace-pre-line">{report.details}</p> : null}
                {report.admin_note ? (
                  <p className="text-xs text-slate-500">Admin note: {report.admin_note}</p>
                ) : null}
                {open ? (
                  <div className="flex flex-col md:flex-row gap-2">
                    <label htmlFor={`note-${report.id}`} className="sr-only">Admin note</label>
                    <input id={`note-${report.id}`} maxLength={1000} value={notes[report.id] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [report.id]: e.target.value }))}
                      placeholder="Note (optional)"
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                    <div className="flex gap-2">
                      <Button size="sm" variant="destructive" isLoading={busyId === report.id}
                        onClick={() => act(report, 'unpublish')}>Unpublish project</Button>
                      <Button size="sm" variant="outline" disabled={busyId === report.id}
                        onClick={() => act(report, 'resolve')}>Mark handled</Button>
                      <Button size="sm" variant="ghost" disabled={busyId === report.id}
                        onClick={() => act(report, 'dismiss')}>Dismiss</Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {page.total > page.items.length ? (
        <p className="text-xs text-slate-500">Showing {page.items.length} of {page.total}.</p>
      ) : null}

      {confirmDialog}
    </div>
  );
}
