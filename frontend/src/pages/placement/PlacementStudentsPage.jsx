import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Select from '@/components/common/Select';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import { cgpaText } from '@/utils/campus';
import { PageHead, panel } from './shared';

const VERIFICATION_LABELS = { verified: 'Verified', self_reported: 'Self reported', none: 'No profile' };
const COMPLETION_LABELS = { finished: 'Finished', in_progress: 'In progress', not_started: 'Not started' };

export default function PlacementStudentsPage() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState({
    search: '', branch: '', batch: '',
    verification: params.get('verification') || '', completion: params.get('completion') || '',
  });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    // Only the answer for the latest filters may update the list.
    let current = true;
    const handle = setTimeout(async () => {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      try {
        const result = await campusService.students({ ...params, limit: 200 });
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
  }, [filters]);

  const set = (field) => (event) => setFilters((f) => ({ ...f, [field]: event.target.value }));
  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-12">
      <PageHead title="Students" note="Linked students of your college. Open a student to verify academic details." />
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
                  <td className="px-4 py-2.5"><Link to={`/placement/students/${s.user_id}`} className="font-medium text-brand-primary hover:underline">{s.name}</Link><p className="text-xs text-slate-500">{s.roll_number}</p></td>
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

