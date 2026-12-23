import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Button from '@/components/common/Button';
import Select from '@/components/common/Select';
import { campusService } from '@/services/campusService';
import { institutionService } from '@/services/institutionService';
import { apiError } from '@/utils/institutions';
import { cgpaText } from '@/utils/campus';
import {
  buildBulkMembershipPayload,
  buildBulkProfilePayload,
  formatBulkSummary,
} from '@/utils/p0TpuWorkflows';
import { PageHead, panel } from './shared';

const VERIFICATION_LABELS = { verified: 'Verified', self_reported: 'Self reported', none: 'No profile' };
const COMPLETION_LABELS = {
  essential_pending: 'Essential pending',
  essential_completed: 'Essential completed',
  full_completed: 'Full completed',
  finished: 'Finished',
  in_progress: 'In progress',
  not_started: 'Not started',
};

export default function PlacementStudentsPage() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'memberships' ? 'memberships' : 'profiles');

  // Profiles tab state
  const [filters, setFilters] = useState({
    search: '', branch: '', batch: '',
    verification: params.get('verification') || '', completion: params.get('completion') || '',
  });
  const [data, setData] = useState(null);
  const [selectedProfiles, setSelectedProfiles] = useState(new Set());

  // Memberships tab state
  const [memQuery, setMemQuery] = useState('');
  const [memStatus, setMemStatus] = useState('pending_approval');
  const [memData, setMemData] = useState(null);
  const [selectedMemberships, setSelectedMemberships] = useState(new Set());

  // Bulk action preview / confirmation state
  const [bulkAction, setBulkAction] = useState('');
  const [attestation, setAttestation] = useState(false);
  const [reason, setReason] = useState('');
  const [bulkResult, setBulkResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadProfiles = async (activeFilters = filters) => {
    const clean = Object.fromEntries(Object.entries(activeFilters).filter(([, v]) => v));
    const result = await campusService.students({ ...clean, limit: 100 });
    setData(result);
    setError('');
  };

  const loadMemberships = async (q = memQuery, status = memStatus) => {
    const result = await institutionService.facultyStudentLinks({ q, status, limit: 100 });
    setMemData(result);
    setError('');
  };

  useEffect(() => {
    if (tab !== 'profiles') return undefined;
    let current = true;
    const handle = setTimeout(async () => {
      try {
        const clean = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
        const result = await campusService.students({ ...clean, limit: 100 });
        if (!current) return;
        setData(result);
        setError('');
      } catch (err) {
        if (!current) return;
        setError(apiError(err, 'Could not load students.'));
      }
    }, 250);
    return () => {
      current = false;
      clearTimeout(handle);
    };
  }, [tab, filters]);

  useEffect(() => {
    if (tab !== 'memberships') return undefined;
    let current = true;
    const handle = setTimeout(async () => {
      try {
        const result = await institutionService.facultyStudentLinks({ q: memQuery, status: memStatus, limit: 100 });
        if (!current) return;
        setMemData(result);
        setError('');
      } catch (err) {
        if (!current) return;
        setError(apiError(err, 'Could not load membership requests.'));
      }
    }, 250);
    return () => {
      current = false;
      clearTimeout(handle);
    };
  }, [tab, memQuery, memStatus]);

  const set = (field) => (event) => {
    setSelectedProfiles(new Set());
    setFilters((f) => ({ ...f, [field]: event.target.value }));
  };

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setBulkAction('');
    setAttestation(false);
    setReason('');
    setBulkResult(null);
    setError('');
  };

  const toggleOne = (setter, id) => setter((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const selectAllFilteredProfiles = async () => {
    const clean = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    const result = await campusService.students({ ...clean, limit: 100 });
    setData(result);
    setSelectedProfiles(new Set((result?.students || []).map((s) => s.user_id)));
  };

  const runBulk = async () => {
    setBusy(true);
    setError('');
    setBulkResult(null);
    try {
      if (tab === 'profiles') {
        const payload = buildBulkProfilePayload({
          selectedIds: selectedProfiles,
          rows: data?.students || [],
          action: bulkAction,
          attestation,
          reason,
        });
        const res = await campusService.bulkDecideProfiles(payload);
        setBulkResult(res);
        setSelectedProfiles(new Set());
        await loadProfiles();
      } else {
        const payload = buildBulkMembershipPayload({
          selectedIds: selectedMemberships,
          rows: memData?.items || [],
          action: bulkAction,
          attestation,
          reason,
        });
        const res = await institutionService.facultyBulkDecideStudentLinks(payload);
        setBulkResult(res);
        setSelectedMemberships(new Set());
        await loadMemberships();
      }
      setBulkAction('');
      setAttestation(false);
      setReason('');
    } catch (err) {
      setError(apiError(err, 'Bulk decision failed.'));
    } finally {
      setBusy(false);
    }
  };

  const activeSelection = tab === 'profiles' ? selectedProfiles : selectedMemberships;
  const needsReason = bulkAction === 'return_for_correction' || bulkAction === 'reject';

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-12">
      <PageHead
        title="Approval queue"
        note="Review and bulk-verify placement profiles or pending college membership requests."
      />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" role="tablist" aria-label="Approval queues">
        <button type="button" role="tab" aria-selected={tab === 'profiles'} onClick={() => switchTab('profiles')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === 'profiles' ? 'bg-brand-primary text-white' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'}`}>
          Pending Placement Profiles
        </button>
        <button type="button" role="tab" aria-selected={tab === 'memberships'} onClick={() => switchTab('memberships')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === 'memberships' ? 'bg-brand-primary text-white' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'}`}>
          Pending Memberships
        </button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {bulkResult && (
        <Alert variant="info">
          <p className="font-medium">{formatBulkSummary(bulkResult)}</p>
          {[...(bulkResult.skipped || []), ...(bulkResult.conflicting || []), ...(bulkResult.failed || [])].slice(0, 6).map((item, idx) => (
            <p key={idx} className="text-xs mt-1">{item.reason}</p>
          ))}
        </Alert>
      )}

      {tab === 'profiles' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="relative lg:col-span-2">
              <span className="sr-only">Search name or roll number</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input value={filters.search} onChange={set('search')} placeholder="Search name or roll number"
                className="w-full rounded-lg border border-brand-border py-2.5 pl-9 pr-3 text-sm focus:border-brand-primary focus:outline-none" />
            </label>
            <Select aria-label="Branch" value={filters.branch} onChange={set('branch')}>
              <option value="">All branches</option>
              {(data?.branches || []).map((b) => <option key={b} value={b}>{b}</option>)}
            </Select>
            <Select aria-label="Batch" value={filters.batch} onChange={set('batch')}>
              <option value="">All batches</option>
              {(data?.batches || []).map((b) => <option key={b} value={b}>{b}</option>)}
            </Select>
            <Select aria-label="Profile" value={filters.completion} onChange={set('completion')}>
              <option value="">Any profile</option>
              {Object.entries(COMPLETION_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Verification">
            {[['', 'Everyone'], ['verified', 'Verified'], ['self_reported', 'Self reported'], ['none', 'No profile'],
              ['pending_changes', 'Changes waiting']].map(([value, label]) => (
              <button key={value} type="button" aria-pressed={filters.verification === value}
                onClick={() => { setSelectedProfiles(new Set()); setFilters((f) => ({ ...f, verification: value })); }}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${filters.verification === value
                  ? 'border-brand-primary bg-brand-primary text-white' : 'border-brand-border bg-white text-slate-700 hover:bg-slate-50'}`}>
                {label}
              </button>
            ))}
          </div>

          {data && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-700">{selectedProfiles.size} selected</span>
                <Button size="sm" variant="outline" onClick={() => setSelectedProfiles(new Set(data.students.map((s) => s.user_id)))}>
                  Select page ({data.students.length})
                </Button>
                <Button size="sm" variant="outline" onClick={selectAllFilteredProfiles}>Select all filtered</Button>
                {selectedProfiles.size > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => { setSelectedProfiles(new Set()); setBulkAction(''); }}>Clear</Button>
                )}
              </div>
              {selectedProfiles.size > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => { setBulkAction('approve'); setAttestation(false); }}>Approve selected</Button>
                  <Button size="sm" variant="outline" onClick={() => { setBulkAction('return_for_correction'); setReason(''); }}>Return for correction</Button>
                  <Button size="sm" variant="outline" onClick={() => { setBulkAction('reject'); setReason(''); }}>Reject</Button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {tab === 'memberships' && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="relative sm:col-span-2">
              <span className="sr-only">Search name, roll or email</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input value={memQuery} onChange={(e) => { setSelectedMemberships(new Set()); setMemQuery(e.target.value); }} placeholder="Search name, roll number or email"
                className="w-full rounded-lg border border-brand-border py-2.5 pl-9 pr-3 text-sm focus:border-brand-primary focus:outline-none" />
            </label>
            <Select aria-label="Membership status" value={memStatus} onChange={(e) => { setSelectedMemberships(new Set()); setMemStatus(e.target.value); }}>
              <option value="pending_approval">Pending review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </Select>
          </div>
          {memData && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-700">{selectedMemberships.size} selected</span>
                <Button size="sm" variant="outline" onClick={() => setSelectedMemberships(new Set(memData.items.map((m) => m.id)))}>
                  Select page ({memData.items.length})
                </Button>
                {selectedMemberships.size > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => { setSelectedMemberships(new Set()); setBulkAction(''); }}>Clear</Button>
                )}
              </div>
              {selectedMemberships.size > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => { setBulkAction('approve'); setAttestation(false); }}>Approve selected</Button>
                  <Button size="sm" variant="outline" onClick={() => { setBulkAction('reject'); setReason(''); }}>Reject</Button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {bulkAction && activeSelection.size > 0 && (
        <section className={`${panel} p-4 space-y-3 border-blue-200 bg-blue-50/40`} aria-label="Bulk confirmation">
          <p className="text-sm font-semibold text-slate-900">
            Confirm {bulkAction.replaceAll('_', ' ')} for {activeSelection.size} selected {activeSelection.size === 1 ? 'record' : 'records'}
          </p>
          {bulkAction === 'approve' && (
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-1" checked={attestation} onChange={(e) => setAttestation(e.target.checked)} />
              <span>I confirm that I reviewed the academic records and supporting evidence for these students.</span>
            </label>
          )}
          {needsReason && (
            <label className="block text-sm text-slate-700">
              Reason for student
              <input className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" value={reason}
                onChange={(e) => setReason(e.target.value)} placeholder="Explain what needs correction or why it was rejected" />
            </label>
          )}
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || (bulkAction === 'approve' && !attestation) || (needsReason && !reason.trim())} onClick={runBulk}>
              Confirm
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setBulkAction('')}>Cancel</Button>
          </div>
        </section>
      )}

      {tab === 'profiles' && data && (
        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[680px] text-left text-sm">
            <caption className="sr-only">Linked students</caption>
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th scope="col" className="px-3 py-2.5 w-10">
                  <input type="checkbox" aria-label="Select visible students"
                    checked={data.students.length > 0 && data.students.every((s) => selectedProfiles.has(s.user_id))}
                    onChange={(e) => setSelectedProfiles(e.target.checked ? new Set(data.students.map((s) => s.user_id)) : new Set())} />
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Student</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Membership</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Branch</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Batch</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">CGPA</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Essential</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Advanced</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.students.map((s) => {
                const essDone = Boolean(s.essential_complete);
                const advDone = Boolean(s.advanced_complete ?? s.completion === 'finished');
                const advLabel = advDone ? 'Completed' : s.completion === 'in_progress' ? 'In progress' : 'Not started';
                const memLabel = (s.membership_status || 'approved').replaceAll('_', ' ');
                return (
                  <tr key={s.user_id}>
                    <td className="px-3 py-2.5">
                      <input type="checkbox" aria-label={`Select ${s.name}`} checked={selectedProfiles.has(s.user_id)}
                        onChange={() => toggleOne(setSelectedProfiles, s.user_id)} />
                    </td>
                    <td className="px-4 py-2.5"><Link to={`/placement/students/${s.user_id}`} className="font-medium text-brand-primary hover:underline">{s.name}</Link><p className="text-xs text-slate-500">{s.roll_number}</p></td>
                    <td className="px-4 py-2.5 capitalize">{memLabel}</td>
                    <td className="px-4 py-2.5">{s.branch || 'Not given'}</td>
                    <td className="px-4 py-2.5">{s.batch || 'Not given'}</td>
                    <td className="px-4 py-2.5">{cgpaText(s)}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${essDone ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                        {essDone ? 'Completed' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{advLabel}</td>
                    <td className="px-4 py-2.5">
                      {VERIFICATION_LABELS[s.verification]}
                      {s.pending_changes > 0 && <span className="ml-1 text-amber-700">· {s.pending_changes} waiting</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {data.students.length === 0 && <p className="p-4 text-sm text-slate-600">No students match these filters.</p>}
          {data.total > data.students.length && (
            <p className="border-t border-slate-100 p-3 text-xs text-slate-500">Showing {data.students.length} of {data.total}. Search to narrow the list.</p>
          )}
        </div>
      )}

      {tab === 'memberships' && memData && (
        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[680px] text-left text-sm">
            <caption className="sr-only">Pending college memberships</caption>
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th scope="col" className="px-3 py-2.5 w-10">
                  <input type="checkbox" aria-label="Select visible memberships"
                    checked={memData.items.length > 0 && memData.items.every((m) => selectedMemberships.has(m.id))}
                    onChange={(e) => setSelectedMemberships(e.target.checked ? new Set(memData.items.map((m) => m.id)) : new Set())} />
                </th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Student</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Email</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Route</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {memData.items.map((m) => (
                <tr key={m.id}>
                  <td className="px-3 py-2.5">
                    <input type="checkbox" aria-label={`Select ${m.user_name}`} checked={selectedMemberships.has(m.id)}
                      onChange={() => toggleOne(setSelectedMemberships, m.id)} />
                  </td>
                  <td className="px-4 py-2.5"><span className="font-medium text-slate-900">{m.user_name}</span><p className="text-xs text-slate-500">{m.roll_number}</p></td>
                  <td className="px-4 py-2.5 break-all">{m.institutional_email}</td>
                  <td className="px-4 py-2.5 capitalize">{m.verification_route}</td>
                  <td className="px-4 py-2.5">{m.status.replaceAll('_', ' ')}</td>
                  <td className="px-4 py-2.5">
                    {m.status === 'pending_approval' && (
                      <div className="flex gap-2">
                        <button type="button" className="text-xs font-medium text-blue-700 hover:underline" disabled={busy}
                          onClick={() => institutionService.facultyDecideStudentLink(m.id, 'approve').then(() => loadMemberships()).catch((err) => setError(apiError(err, 'Could not approve.')))}>
                          Approve
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {memData.items.length === 0 && <p className="p-4 text-sm text-slate-600">No membership requests in this view.</p>}
        </div>
      )}
    </div>
  );
}
