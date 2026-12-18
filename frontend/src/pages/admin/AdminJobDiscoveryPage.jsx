import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { jobDiscoveryService } from '@/services/jobDiscoveryService';
import { apiError } from '@/utils/institutions';

const panel = 'rounded-xl border border-brand-border bg-white p-5';
const NOT_SPECIFIED = 'Not specified';
const SOURCES = [
  { value: 'youth4work', label: 'Youth4work (internships)' },
  { value: 'jooble', label: 'Jooble India (jobs)' },
];
const TYPES = {
  youth4work: [
    { value: '', label: 'Any type' },
    { value: 'internship', label: 'Internship' },
    { value: 'full-time', label: 'Full-time' },
    { value: 'part-time', label: 'Part-time' },
    { value: 'work-from-home', label: 'Work from home' },
  ],
  // Jooble has no type filter; "Internship" adds the word to the search.
  jooble: [
    { value: '', label: 'Any type' },
    { value: 'internship', label: 'Internship (adds to keywords)' },
  ],
};
const STATUSES = [
  { value: 'pending', label: 'Waiting for review' },
  { value: 'approved', label: 'Published' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'archived', label: 'Archived' },
];
const PAGE_SIZE = 20;

function formatDate(value) {
  if (!value) return NOT_SPECIFIED;
  return new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Usage({ usage }) {
  if (!usage) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {Object.entries(usage).map(([key, info]) => (
        <div key={key} className={panel}>
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">{info.name}</p>
            {!info.configured && <Badge variant="underReview">Key not set</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {info.daily_limit
              ? `${info.calls_today} of ${info.daily_limit} calls used today`
              : `${info.calls_last_minute} of ${info.per_minute_limit} calls this minute, ${info.calls_today} today`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Last fetch: {info.last_fetch_at ? new Date(info.last_fetch_at).toLocaleString('en-IN') : 'never'}
            {info.last_ok === false && info.last_error ? `. Error: ${info.last_error}` : ''}
          </p>
        </div>
      ))}
    </div>
  );
}

function ListingCard({ item, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [linkProblem, setLinkProblem] = useState(false);

  const startEdit = () => {
    setForm({
      title: item.title || '', company_name: item.company_name || '', location: item.location || '',
      job_type: item.job_type || '', work_mode: item.work_mode || '', salary: item.salary || '',
      experience: item.experience || '', summary: item.summary || '', apply_url: item.apply_url || '',
    });
    setEditing(true);
  };
  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      onChanged();
    } catch (err) {
      const message = apiError(err, 'Something went wrong.');
      if (err?.response?.status === 409 && /link/i.test(message)) setLinkProblem(true);
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(async () => {
    const payload = { ...form };
    ['job_type', 'work_mode'].forEach((k) => { if (!payload[k]) delete payload[k]; });
    await jobDiscoveryService.edit(item.id, payload);
    setEditing(false);
  });
  const decide = (action, extra = {}) => run(() => jobDiscoveryService.decide(item.id, action, extra));

  const facts = [
    ['Company', item.company_name], ['Location', item.location], ['Type', item.job_type],
    ['Work mode', item.work_mode], ['Pay', item.salary], ['Experience', item.experience],
    ['Listed', item.posted_at ? formatDate(item.posted_at) : null],
  ];

  return (
    <li className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500">{item.source === 'jooble' ? 'Jooble' : 'Youth4work'}</p>
          <h3 className="mt-0.5 font-semibold text-slate-900 break-words">{item.title}</h3>
        </div>
        <a href={item.apply_url} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm font-medium text-brand-primary hover:underline">
          Original listing <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </div>

      {!editing ? (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-4">
            {facts.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className={`truncate ${value ? 'text-slate-800' : 'text-slate-400'}`}>{value || NOT_SPECIFIED}</dd>
              </div>
            ))}
          </dl>
          {item.skills?.length > 0 && <p className="mt-2 text-xs text-slate-500">Skills: {item.skills.join(', ')}</p>}
          {item.summary && <p className="mt-2 text-sm text-slate-600 line-clamp-3">{item.summary}</p>}
          {item.reason && <p className="mt-2 text-xs text-slate-500">Note: {item.reason}</p>}
        </>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Input label="Title" value={form.title} onChange={set('title')} />
          <Input label="Company" value={form.company_name} onChange={set('company_name')} />
          <Input label="Location" value={form.location} onChange={set('location')} />
          <Select label="Type" value={form.job_type} onChange={set('job_type')}>
            <option value="">Pick a type</option>
            {['Internship', 'Full-time', 'Part-time', 'Contract'].map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
          <Select label="Work mode" value={form.work_mode} onChange={set('work_mode')}>
            <option value="">Not specified</option>
            {['Remote', 'Hybrid', 'Onsite'].map((t) => <option key={t} value={t}>{t}</option>)}
          </Select>
          <Input label="Pay (only if the listing says)" value={form.salary} onChange={set('salary')} />
          <Input label="Experience (only if the listing says)" value={form.experience} onChange={set('experience')} />
          <Input label="Application link" value={form.apply_url} onChange={set('apply_url')} />
          <Textarea label="Summary" rows={4} containerClassName="sm:col-span-2" value={form.summary} onChange={set('summary')} />
        </div>
      )}

      {error && <Alert variant="error" className="mt-3">{error}</Alert>}

      <div className="mt-4 flex flex-wrap gap-2">
        {item.status === 'pending' && !editing && (
          <>
            <Button size="sm" onClick={() => decide('approve')} disabled={busy}>Publish</Button>
            {linkProblem && (
              <Button size="sm" variant="outline" onClick={() => decide('approve', { skip_link_check: true })} disabled={busy}>
                Publish anyway
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={startEdit} disabled={busy}>Edit</Button>
            <Button size="sm" variant="ghost" onClick={() => decide('reject', { reason: 'Not a fit for AspirePath.' })} disabled={busy}>Reject</Button>
          </>
        )}
        {editing && (
          <>
            <Button size="sm" onClick={save} disabled={busy}>Save</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
          </>
        )}
        {item.status === 'approved' && (
          <Button size="sm" variant="outline" onClick={() => decide('archive', { reason: 'Expired or closed.' })} disabled={busy}>
            Archive (expired or closed)
          </Button>
        )}
      </div>
    </li>
  );
}

export default function AdminJobDiscoveryPage() {
  const [query, setQuery] = useState({ source: 'youth4work', keywords: '', location: '', job_type: 'internship', page: 1 });
  const [usage, setUsage] = useState(null);
  const [fetching, setFetching] = useState(false);
  const [fetchResult, setFetchResult] = useState(null);
  const [fetchError, setFetchError] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState({ items: [], total: 0, counts: {} });
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  const loadUsage = useCallback(() => {
    jobDiscoveryService.usage().then(setUsage).catch(() => setUsage(null));
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      setList(await jobDiscoveryService.list({ status: statusFilter, limit: PAGE_SIZE, offset }));
    } catch (err) {
      setListError(apiError(err, 'Could not load listings.'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, offset]);

  useEffect(() => { loadUsage(); }, [loadUsage]);
  useEffect(() => { loadList(); }, [loadList]);

  const set = (name) => (e) => setQuery((q) => ({
    ...q, [name]: e.target.value, page: 1, ...(name === 'source' ? { job_type: e.target.value === 'youth4work' ? 'internship' : '' } : {}),
  }));

  const runFetch = async (page = query.page) => {
    setFetching(true);
    setFetchError('');
    try {
      const result = await jobDiscoveryService.fetch({ ...query, page, job_type: query.job_type || null });
      setFetchResult(result);
      setQuery((q) => ({ ...q, page }));
      if (statusFilter === 'pending' && offset === 0) loadList(); else { setStatusFilter('pending'); setOffset(0); }
    } catch (err) {
      setFetchError(apiError(err, 'Fetch failed.'));
    } finally {
      setFetching(false);
      loadUsage();
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Job discovery"
        description="Fetch jobs and internships from Jooble and Youth4work. Nothing reaches students until you publish it. Fields the source does not give stay Not specified."
        actions={<Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={() => { loadUsage(); loadList(); }}>Refresh</Button>}
      />

      <Usage usage={usage} />

      <section className={panel}>
        <h2 className="font-semibold text-slate-900">Fetch listings</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select label="Source" value={query.source} onChange={set('source')}>
            {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          <Input label="Keywords" placeholder="python, marketing" value={query.keywords} onChange={set('keywords')} />
          <Input label="City" placeholder="Hyderabad" value={query.location} onChange={set('location')} />
          <Select label="Type" value={query.job_type} onChange={set('job_type')}>
            {TYPES[query.source].map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button leftIcon={Search} onClick={() => runFetch(1)} disabled={fetching}>{fetching ? 'Fetching...' : 'Fetch'}</Button>
          {fetchResult?.has_more && (
            <Button variant="outline" onClick={() => runFetch(query.page + 1)} disabled={fetching}>Fetch page {query.page + 1}</Button>
          )}
          {fetchResult && (
            <p className="text-sm text-slate-600">
              Page {fetchResult.page}: {fetchResult.found} found, {fetchResult.added} new, {fetchResult.duplicates} already stored.
            </p>
          )}
        </div>
        {fetchError && <Alert variant="error" className="mt-3">{fetchError}</Alert>}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Listing status">
          {STATUSES.map((s) => (
            <button key={s.value} type="button" role="tab" aria-selected={statusFilter === s.value}
              onClick={() => { setStatusFilter(s.value); setOffset(0); }}
              className={`rounded-full px-3 py-1.5 text-sm font-medium border ${statusFilter === s.value ? 'border-brand-primary bg-brand-veryLight text-brand-primary' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
              {s.label} ({list.counts?.[s.value] || 0})
            </button>
          ))}
        </div>
        {listError && <Alert variant="error">{listError}</Alert>}
        {loading ? (
          <p className="text-sm text-slate-500">Loading...</p>
        ) : list.items.length === 0 ? (
          <p className={`${panel} text-sm text-slate-500`}>Nothing here. Fetch listings above to start.</p>
        ) : (
          <ul className="space-y-3">
            {list.items.map((item) => <ListingCard key={item.id} item={item} onChanged={() => { loadList(); }} />)}
          </ul>
        )}
        {list.total > PAGE_SIZE && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</Button>
            <span className="text-sm text-slate-600">{offset + 1} to {Math.min(offset + PAGE_SIZE, list.total)} of {list.total}</span>
            <Button size="sm" variant="outline" disabled={offset + PAGE_SIZE >= list.total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</Button>
          </div>
        )}
      </section>
    </div>
  );
}
