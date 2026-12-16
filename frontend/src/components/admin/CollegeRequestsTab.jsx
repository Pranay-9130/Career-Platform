import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import { institutionService } from '@/services/institutionService';
import { apiError } from '@/utils/institutions';

const FILTERS = [
  { value: 'pending_approval', label: 'Waiting for approval' },
  { value: 'pending_email', label: 'Email not confirmed' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected,cancelled', label: 'Rejected or cancelled' },
  { value: '', label: 'All' },
];
const STATUS = {
  pending_email: { label: 'Email not confirmed', variant: 'draft' },
  pending_approval: { label: 'Waiting', variant: 'underReview' },
  approved: { label: 'Approved', variant: 'approved' },
  rejected: { label: 'Rejected', variant: 'rejected' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

function RequestRow({ item, onDecided }) {
  const [name, setName] = useState(item.college_name);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const view = STATUS[item.status] || { label: item.status, variant: 'neutral' };

  const decide = async (action) => {
    setBusy(action);
    setError('');
    try {
      await institutionService.adminDecideCollegeRequest(item.id, action, reason, action === 'approve' ? name : null);
      await onDecided();
    } catch (err) {
      setError(apiError(err, 'Could not save the decision.'));
    } finally {
      setBusy('');
    }
  };

  const facts = [
    ['City', [item.city, item.state].filter(Boolean).join(', ')],
    ['Website', item.website],
    ['Domains', item.domains.join(', ')],
    ['Students', item.student_count],
    ['CGPA scale', item.grading_scale ? `Out of ${item.grading_scale}` : ''],
    ['Requested by', `${item.user_name || ''} (${item.user_email}), ${item.designation}`],
    ['Official email', `${item.official_email}${item.status === 'pending_email' ? ' (not confirmed)' : ' (confirmed)'}`],
    ['Phone', item.phone],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-900">{item.college_name}</p>
        <Badge variant={view.variant} size="sm">{view.label}</Badge>
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="flex gap-2"><dt className="w-28 shrink-0 text-brand-muted">{label}</dt><dd className="min-w-0 break-words">{value}</dd></div>
        ))}
      </dl>
      {item.note && <p className="text-sm text-slate-700">Note: {item.note}</p>}
      {item.reason && <p className="text-sm text-slate-600">Reason: {item.reason}</p>}
      {item.status === 'pending_approval' && (
        <div className="space-y-3 rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-brand-muted">
            Approving adds the college with these domains and gives the requester placement staff access. Check the website and the email first.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input name={`college-name-${item.id}`} label="College name to use" value={name} onChange={(e) => setName(e.target.value)} />
            <Input name={`reason-${item.id}`} label="Reason (needed to reject)" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" isLoading={busy === 'approve'} onClick={() => decide('approve')}>Approve and add college</Button>
            <Button size="sm" variant="outline" isLoading={busy === 'reject'} disabled={!reason.trim()} onClick={() => decide('reject')}>Reject</Button>
          </div>
        </div>
      )}
      {error && <Alert variant="error" onClose={() => setError('')}>{error}</Alert>}
    </li>
  );
}

/** Admin, Colleges: requests from placement officers to add their college. */
export default function CollegeRequestsTab() {
  const [statusFilter, setStatusFilter] = useState('pending_approval');
  const [page, setPage] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setPage(await institutionService.adminCollegeRequests({ limit: 100, status: statusFilter || undefined }));
    } catch (err) {
      setError(apiError(err, 'Could not load requests.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Select id="filter-college-requests" containerClassName="sm:w-64" label="Show" value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}>
          {FILTERS.map((f) => <option key={f.label} value={f.value}>{f.label}</option>)}
        </Select>
        <Button variant="ghost" onClick={load} leftIcon={RefreshCw}>Refresh</Button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {loading ? (
        <p className="text-sm text-brand-muted">Loading...</p>
      ) : page.items.length === 0 ? (
        <div className="rounded-xl border border-brand-border bg-white p-5 text-sm text-brand-muted">Nothing here right now.</div>
      ) : (
        <ul className="divide-y divide-brand-border rounded-xl border border-brand-border bg-white">
          {page.items.map((item) => <RequestRow key={item.id} item={item} onDecided={load} />)}
        </ul>
      )}
    </div>
  );
}
