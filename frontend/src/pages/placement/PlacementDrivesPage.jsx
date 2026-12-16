import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { Copy, Plus, Search } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import LinkButton from '@/components/common/LinkButton';
import Select from '@/components/common/Select';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import { DRIVE_STATUS_VIEW, filterDrives, formatDate } from '@/utils/campus';
import { PageHead, panel } from './shared';

const STATUS_TABS = [
  { value: '', label: 'All' },
  { value: 'published', label: 'Open' },
  { value: 'draft', label: 'Draft' },
  { value: 'closed', label: 'Closed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function PlacementDrivesPage() {
  const [params, setParams] = useSearchParams();
  const status = STATUS_TABS.some((t) => t.value === params.get('status')) ? params.get('status') : '';
  const { refreshOverview } = useOutletContext() || {};
  const navigate = useNavigate();
  const [drives, setDrives] = useState(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [copying, setCopying] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    campusService.drives().then(setDrives).catch((err) => setError(apiError(err, 'Could not load drives.')));
  }, []);

  const counts = useMemo(() => {
    const out = { '': drives?.length || 0 };
    (drives || []).forEach((d) => { out[d.status] = (out[d.status] || 0) + 1; });
    return out;
  }, [drives]);
  const rows = useMemo(() => filterDrives(drives || [], { status, search, sort }), [drives, status, search, sort]);

  const copy = async (drive) => {
    setCopying(drive.id);
    try {
      const fresh = await campusService.copyDrive(drive.id);
      refreshOverview?.();
      navigate(`/placement/drives/${fresh.id}/edit`);
    } catch (err) {
      setError(apiError(err, 'Could not copy the drive.'));
      setCopying(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-12">
      <PageHead
        title="Drives"
        note="Every campus drive for your college. Copy last year's drive to start faster."
        action={<LinkButton to="/placement/drives/new" leftIcon={Plus}>New drive</LinkButton>}
      />

      <div className="flex flex-wrap gap-1 border-b border-slate-200" role="tablist" aria-label="Drive status">
        {STATUS_TABS.map((tab) => (
          <button key={tab.value || 'all'} type="button" role="tab" aria-selected={status === tab.value}
            onClick={() => setParams(tab.value ? { status: tab.value } : {})}
            className={`px-3 py-2 text-sm ${status === tab.value
              ? 'border-b-2 border-brand-primary font-semibold text-brand-primary' : 'font-medium text-slate-600 hover:text-slate-900'}`}>
            {tab.label} <span className="tabular-nums text-slate-400">{counts[tab.value] || 0}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search title or company</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or company"
            className="w-full rounded-lg border border-brand-border py-2.5 pl-9 pr-3 text-sm focus:border-brand-primary focus:outline-none" />
        </label>
        <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} containerClassName="sm:w-48">
          <option value="newest">Newest first</option>
          <option value="deadline">Closing first</option>
        </Select>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {!drives && !error && <p className="text-sm text-slate-500">Loading...</p>}
      {drives && rows.length === 0 && (
        <div className={`${panel} border-dashed p-6 text-center text-sm text-slate-600`}>
          {drives.length === 0
            ? 'No drives yet. Create one, set who can apply, and see how many students match before you publish.'
            : 'No drives match.'}
        </div>
      )}
      {rows.length > 0 && (
        <ul className={`${panel} divide-y divide-slate-100`}>
          {rows.map((drive) => {
            const view = DRIVE_STATUS_VIEW[drive.status];
            return (
              <li key={drive.id} className="flex flex-wrap items-center gap-3 p-4">
                <Link to={`/placement/drives/${drive.id}`} className="min-w-0 flex-1 hover:text-brand-primary">
                  <p className="font-medium text-slate-900">{drive.title} · {drive.company_name}</p>
                  <p className="text-xs text-slate-500">
                    {drive.counts.eligible} eligible, {drive.counts.needs_review} need review, {drive.counts.interested} interested,
                    {' '}{drive.counts.shortlisted} shortlisted
                    {drive.deadline && <> · Apply by {formatDate(drive.deadline)}</>}
                    {drive.counts.flagged > 0 && <span className="text-amber-700"> · {drive.counts.flagged} no longer match</span>}
                  </p>
                </Link>
                <Badge variant={view.variant} size="sm">{view.label}</Badge>
                <Button size="sm" variant="outline" leftIcon={Copy} onClick={() => copy(drive)} disabled={copying === drive.id}
                  aria-label={`Copy ${drive.title}`}>
                  Copy
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
