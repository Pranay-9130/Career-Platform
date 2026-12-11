import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import LinkButton from '@/components/common/LinkButton';
import Select from '@/components/common/Select';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import { DRIVE_STATUS_VIEW, cgpaText, formatDate } from '@/utils/campus';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'drives', label: 'Drives' },
  { value: 'students', label: 'Students' },
];
const panel = 'rounded-xl border border-brand-border bg-white';

function Stat({ label, value, to }) {
  const body = (
    <>
      <p className="text-2xl font-semibold text-slate-900">{value}</p>
      <p className="mt-0.5 text-sm text-slate-600">{label}</p>
    </>
  );
  return to
    ? <Link to={to} className={`${panel} block p-4 hover:border-brand-primary`}>{body}</Link>
    : <div className={`${panel} p-4`}>{body}</div>;
}

function Overview({ data }) {
  if (!data) return <p className="text-sm text-slate-500">Loading...</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">
        {data.colleges.length === 1 ? <>College: <strong>{data.colleges[0].name}</strong></> : `${data.colleges.length} colleges`}
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Linked students" value={data.students} to="/placement-cell?tab=students" />
        <Stat label="Finished placement profile" value={data.profiles_finished} to="/placement-cell?tab=students" />
        <Stat label="Detail changes waiting" value={data.pending_changes} />
        <Stat label="Open drives" value={data.drives.published} to="/placement-cell?tab=drives" />
      </div>
      <p className="text-sm text-slate-600">
        {data.drives.draft} draft, {data.drives.closed} closed and {data.drives.cancelled} cancelled drives.
      </p>
    </div>
  );
}

function Drives({ drives }) {
  if (!drives) return <p className="text-sm text-slate-500">Loading...</p>;
  if (drives.length === 0) {
    return (
      <div className={`${panel} border-dashed p-6 text-center text-sm text-slate-600`}>
        No drives yet. Create one, set who can apply, and see how many students match before you publish.
      </div>
    );
  }
  return (
    <ul className={`${panel} divide-y divide-slate-100`}>
      {drives.map((drive) => {
        const view = DRIVE_STATUS_VIEW[drive.status];
        return (
          <li key={drive.id}>
            <Link to={`/placement-cell/drives/${drive.id}`} className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-slate-50">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{drive.title} · {drive.company_name}</p>
                <p className="text-xs text-slate-500">
                  {drive.counts.eligible} eligible, {drive.counts.needs_review} need review, {drive.counts.interested} interested,
                  {' '}{drive.counts.shortlisted} shortlisted
                  {drive.deadline && <> · Apply by {formatDate(drive.deadline)}</>}
                </p>
              </div>
              <Badge variant={view.variant} size="sm">{view.label}</Badge>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const VERIFICATION_LABELS = { verified: 'Verified', self_reported: 'Self reported', none: 'No profile' };
const COMPLETION_LABELS = { finished: 'Finished', in_progress: 'In progress', not_started: 'Not started' };

function Students() {
  const [filters, setFilters] = useState({ search: '', branch: '', batch: '', verification: '', completion: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const handle = setTimeout(async () => {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      try {
        setData(await campusService.students({ ...params, limit: 200 }));
        setError('');
      } catch (err) {
        setError(apiError(err, 'Could not load students.'));
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [filters]);

  const set = (field) => (event) => setFilters((f) => ({ ...f, [field]: event.target.value }));
  return (
    <div className="space-y-4">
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
            onClick={() => setFilters((f) => ({ ...f, verification: value }))}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${filters.verification === value
              ? 'border-brand-primary bg-brand-primary text-white' : 'border-brand-border bg-white text-slate-700 hover:bg-slate-50'}`}>
            {label}
          </button>
        ))}
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {data && (
        <div className={`${panel} overflow-x-auto`}>
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">Linked students</caption>
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">Student</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Branch</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Batch</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">CGPA</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Profile</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.students.map((s) => (
                <tr key={s.user_id}>
                  <td className="px-4 py-2.5"><p className="font-medium text-slate-900">{s.name}</p><p className="text-xs text-slate-500">{s.roll_number}</p></td>
                  <td className="px-4 py-2.5">{s.branch || 'Not given'}</td>
                  <td className="px-4 py-2.5">{s.batch || 'Not given'}</td>
                  <td className="px-4 py-2.5">{cgpaText(s)}</td>
                  <td className="px-4 py-2.5">{COMPLETION_LABELS[s.completion]}</td>
                  <td className="px-4 py-2.5">
                    {VERIFICATION_LABELS[s.verification]}
                    {s.pending_changes > 0 && <span className="ml-1 text-amber-700">· {s.pending_changes} waiting</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.students.length === 0 && <p className="p-4 text-sm text-slate-600">No students match these filters.</p>}
          {data.total > data.students.length && (
            <p className="border-t border-slate-100 p-3 text-xs text-slate-500">Showing {data.students.length} of {data.total}. Search to narrow the list.</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function PlacementCellPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'overview';
  const [overview, setOverview] = useState(null);
  const [drives, setDrives] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [o, d] = await Promise.all([campusService.overview(), campusService.drives()]);
      setOverview(o);
      setDrives(d);
    } catch (err) {
      setError(apiError(err, 'Could not load the placement cell.'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Placement cell</h1>
          <p className="mt-1 text-sm text-slate-600">Your college&apos;s students and campus drives.</p>
        </div>
        <LinkButton to="/placement-cell/drives/new" leftIcon={Plus}>New drive</LinkButton>
      </div>

      <nav aria-label="Placement cell" className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t.value} type="button" aria-current={tab === t.value ? 'page' : undefined}
            onClick={() => setParams(t.value === 'overview' ? {} : { tab: t.value })}
            className={`px-4 py-2 text-sm ${tab === t.value
              ? 'border-b-2 border-brand-primary font-semibold text-brand-primary' : 'font-medium text-slate-600 hover:text-slate-900'}`}>
            {t.label}
          </button>
        ))}
      </nav>

      {error && <Alert variant="error">{error}</Alert>}
      {!error && tab === 'overview' && <Overview data={overview} />}
      {!error && tab === 'drives' && <Drives drives={drives} />}
      {!error && tab === 'students' && <Students />}
    </div>
  );
}
