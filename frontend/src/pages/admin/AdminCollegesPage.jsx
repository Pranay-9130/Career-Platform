import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import RosterManager from '@/components/placement/RosterManager';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { useConfirmDialog } from '@/components/common/ConfirmDialog';
import CollegeRequestsTab from '@/components/admin/CollegeRequestsTab';
import { institutionService } from '@/services/institutionService';
import {
  CHANGE_STATUS,
  CHANGE_TYPE_LABELS,
  COLLEGE_STATUS,
  DECISION_LABELS,
  DOMAIN_KIND_LABELS,
  LINK_STATUS,
  apiError,
  changeSummary,
  decisionProblem,
  decisionsFor,
  eventLabel,
  statusInfo,
} from '@/utils/institutions';

const panel = 'rounded-xl border border-brand-border bg-white p-5';
const TABS = [
  { id: 'colleges', label: 'Colleges' },
  { id: 'requests', label: 'College requests' },
  { id: 'students', label: 'Student links' },
  { id: 'faculty', label: 'Faculty requests' },
  { id: 'changes', label: 'Detail changes' },
];
const STATUS_FILTERS = [
  { value: 'pending_approval', label: 'Waiting for approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'pending_email', label: 'Email not confirmed' },
  { value: 'rejected,revoked', label: 'Rejected or removed' },
  { value: '', label: 'All' },
];
const CHANGE_FILTERS = [
  { value: 'pending_approval', label: 'Waiting for approval' },
  { value: 'pending_email', label: 'New email not confirmed' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected,cancelled', label: 'Rejected or cancelled' },
  { value: '', label: 'All' },
];

function formatWhen(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

function LinkHistory({ kind, id }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    institutionService.adminHistory(kind, id)
      .then((rows) => live && setItems(rows))
      .catch((err) => live && setError(apiError(err, 'Could not load the history.')));
    return () => { live = false; };
  }, [kind, id]);

  if (error) return <Alert variant="error">{error}</Alert>;
  if (!items) return <p className="text-xs text-brand-muted">Loading history...</p>;
  if (items.length === 0) return <p className="text-xs text-brand-muted">No history yet.</p>;
  return (
    <ol className="space-y-1 rounded-lg bg-slate-50 p-3 text-xs text-brand-text">
      {items.map((item) => (
        <li key={item.id}>
          <span className="text-brand-muted">{formatWhen(item.created_at)}</span>
          {' '}<span className="font-medium">{eventLabel(item.event)}</span>
          {item.actor_name ? ` by ${item.actor_name}` : ''}
          {item.reason ? `. Reason: ${item.reason}` : ''}
        </li>
      ))}
    </ol>
  );
}

function collegeForm(college) {
  return {
    name: college?.name || '',
    status: college?.status || 'draft',
    auto_link_enabled: Boolean(college?.auto_link_enabled),
    institutional_otp_enabled: college?.institutional_otp_enabled ?? true,
    roster_enabled: Boolean(college?.roster_enabled),
    manual_enabled: Boolean(college?.manual_enabled),
    grading_scale: college?.grading_scale || '',
    cgpa_rule: college?.cgpa_rule || '',
  };
}

function CollegeEditor({ college, onSaved, onCancel }) {
  const [form, setForm] = useState(() => collegeForm(college));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const save = async (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2) {
      setError('Enter the college name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const saved = college
        ? await institutionService.adminUpdate(college.id, form)
        : await institutionService.adminCreate(form);
      onSaved(saved);
    } catch (err) {
      setError(apiError(err, 'Could not save the college.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-3">
      {error && <Alert variant="error">{error}</Alert>}
      <Input label="College name" value={form.name} onChange={set('name')} maxLength={200} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Select id={`college-status-${college?.id || "new"}`} label="Status" value={form.status} onChange={set('status')}>
          {Object.entries(COLLEGE_STATUS).map(([value, info]) => (
            <option key={value} value={value}>{info.label}</option>
          ))}
        </Select>
        <Input label="Grading scale (optional)" value={form.grading_scale} onChange={set('grading_scale')}
          placeholder="For example 10" maxLength={20} />
      </div>
      <Textarea label="CGPA rule (optional)" value={form.cgpa_rule} onChange={set('cgpa_rule')} rows={2}
        maxLength={2000} placeholder="For example: percentage = (CGPA - 0.75) x 10" />
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Membership verification methods</legend>
        {[
          ['institutional_otp_enabled', 'Institutional email'],
          ['roster_enabled', 'Authorized student roster'],
          ['manual_enabled', 'Manual review using verified account email'],
        ].map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form[key]} onChange={set(key)} />{label}
          </label>
        ))}
      </fieldset>
      <label className="flex items-start gap-2 text-sm text-brand-text">
        <input type="checkbox" className="mt-1" checked={form.auto_link_enabled} onChange={set('auto_link_enabled')} />
        <span>
          Approve students on their own once they confirm a student email domain.
          <span className="block text-xs text-brand-muted">Shared domains and faculty always need an admin.</span>
        </span>
      </label>
      <div className="flex gap-2">
        <Button type="submit" isLoading={busy}>{college ? 'Save changes' : 'Add college'}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function DomainList({ college, onChanged, confirm }) {
  const [domain, setDomain] = useState('');
  const [kind, setKind] = useState('student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const add = async (event) => {
    event.preventDefault();
    if (!domain.trim()) return;
    setBusy(true);
    setError('');
    try {
      onChanged(await institutionService.adminAddDomain(college.id, { domain: domain.trim(), kind }));
      setDomain('');
    } catch (err) {
      setError(apiError(err, 'Could not add the domain.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item) => {
    const ok = await confirm({
      title: 'Remove this domain?',
      message: `${item.domain} will no longer be accepted for new links. People already approved keep their link.`,
      confirmLabel: 'Remove',
    });
    if (!ok) return;
    setError('');
    try {
      onChanged(await institutionService.adminRemoveDomain(college.id, item.id));
    } catch (err) {
      setError(apiError(err, 'Could not remove the domain.'));
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-brand-text">Email domains</p>
      {error && <Alert variant="error" onClose={() => setError('')}>{error}</Alert>}
      {college.domains.length === 0 ? (
        <p className="text-sm text-brand-muted">No domains yet. Students cannot link until one is added.</p>
      ) : (
        <ul className="divide-y divide-brand-border rounded-lg border border-brand-border">
          {college.domains.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="font-medium text-brand-text">{item.domain}</span>
              <span className="flex items-center gap-2">
                <span className="text-xs text-brand-muted">{DOMAIN_KIND_LABELS[item.kind] || item.kind}</span>
                <button type="button" aria-label={`Remove ${item.domain}`} onClick={() => remove(item)}
                  className="rounded p-1 text-brand-muted hover:bg-slate-100 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <div className="min-w-[12rem] flex-1">
          <Input label="New domain" value={domain} onChange={(e) => setDomain(e.target.value)}
            placeholder="college.edu.in" maxLength={255} />
        </div>
        <Select id={`domain-kind-${college.id}`} containerClassName="sm:w-64" label="Used by" value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(DOMAIN_KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
        <Button type="submit" variant="outline" isLoading={busy} leftIcon={Plus}>Add</Button>
      </form>
    </div>
  );
}

function CollegesTab({ confirm }) {
  const [colleges, setColleges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // college id, 'new' or null

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setColleges(await institutionService.adminList());
    } catch (err) {
      setError(apiError(err, 'Could not load colleges.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const replace = (saved) => {
    setColleges((prev) => {
      const exists = prev.some((c) => c.id === saved.id);
      const next = exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved];
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });
  };

  return (
    <div className="space-y-4">
      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button onClick={() => setEditing('new')} leftIcon={Plus} disabled={editing === 'new'}>
          Add college
        </Button>
        <Button variant="ghost" onClick={load} leftIcon={RefreshCw}>Refresh</Button>
      </div>
      {editing === 'new' && (
        <div className={panel}>
          <CollegeEditor onSaved={(saved) => { replace(saved); setEditing(null); }} onCancel={() => setEditing(null)} />
        </div>
      )}
      {loading ? (
        <p className="text-sm text-brand-muted">Loading colleges...</p>
      ) : colleges.length === 0 ? (
        <div className={`${panel} text-sm text-brand-muted`}>No colleges yet. Add one to let students link.</div>
      ) : (
        colleges.map((college) => {
          const info = statusInfo(college.status, COLLEGE_STATUS);
          return (
            <div key={college.id} className={`${panel} space-y-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-brand-text">{college.name}</h2>
                    <Badge variant={info.variant} size="sm">{info.label}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-brand-muted">
                    {college.approved_students} students and {college.approved_faculty} faculty linked.
                    {' '}{college.waiting_students + college.waiting_faculty} waiting.
                    {' '}{college.auto_link_enabled ? 'Auto approval on.' : 'Every link checked by an admin.'}
                  </p>
                </div>
                {editing !== college.id && (
                  <Button variant="outline" size="sm" onClick={() => setEditing(college.id)}>Edit</Button>
                )}
              </div>
              {editing === college.id && (
                <CollegeEditor college={college} onSaved={(saved) => { replace(saved); setEditing(null); }}
                  onCancel={() => setEditing(null)} />
              )}
              <DomainList college={college} onChanged={replace} confirm={confirm} />
              {college.status === 'approved' && college.roster_enabled && <details><summary className="cursor-pointer text-sm font-medium">Manage student roster</summary><RosterManager collegeId={college.id} /></details>}
            </div>
          );
        })
      )}
    </div>
  );
}

function DecisionRow({ item, kind, onDecided }) {
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const isChange = kind === 'changes';
  const info = statusInfo(item.status, isChange ? CHANGE_STATUS : LINK_STATUS);
  const choices = isChange ? (item.status === 'pending_approval' ? ['approve', 'reject'] : []) : decisionsFor(item.status);

  const send = async (chosen) => {
    const problem = decisionProblem(chosen, reason);
    if (problem) {
      setAction(chosen);
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await institutionService.adminDecide(kind, item.id, chosen, reason.trim());
      setAction('');
      setReason('');
      onDecided();
    } catch (err) {
      setError(apiError(err, 'Could not save the decision.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-brand-text">{item.user_name} <span className="font-normal text-brand-muted">{item.user_email}</span></p>
          {isChange ? (
            <>
              <p className="text-brand-muted">{CHANGE_TYPE_LABELS[item.request_type] || 'Change'}</p>
              <ul className="mt-1 text-brand-text">
                {changeSummary(item).map((line) => <li key={line}>{line}</li>)}
              </ul>
            </>
          ) : (
            <p className="text-brand-muted">
              {item.institution_name} · {item.institutional_email}
              {kind === 'students' ? ` · Roll ${item.roll_number}` : ` · ${item.designation}`}
            </p>
          )}
          {kind === 'faculty' && item.proof_note && <p className="mt-1 text-brand-muted">{item.proof_note}</p>}
          {item.reason && <p className="mt-1 text-brand-muted">Reason given: {item.reason}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={info.variant} size="sm">{info.label}</Badge>
          {!isChange && (
            <Button size="sm" variant="ghost" onClick={() => setShowHistory((open) => !open)}>
              {showHistory ? 'Hide history' : 'History'}
            </Button>
          )}
          {choices.map((choice) => (
            <Button key={choice} size="sm" variant={choice === 'approve' ? 'primary' : 'outline'} disabled={busy}
              isLoading={busy && action === choice}
              onClick={() => (choice === 'approve' || action === choice ? send(choice) : (setAction(choice), setError('')))}>
              {DECISION_LABELS[choice]}
            </Button>
          ))}
        </div>
      </div>
      {(action === 'reject' || action === 'revoke') && (
        <div className="space-y-2">
          <Textarea label="Reason (the person will see this)" value={reason} onChange={(e) => setReason(e.target.value)}
            rows={2} maxLength={1000} />
          <div className="flex gap-2">
            <Button size="sm" isLoading={busy} onClick={() => send(action)}>{DECISION_LABELS[action]}</Button>
            <Button size="sm" variant="ghost" onClick={() => { setAction(''); setError(''); }}>Cancel</Button>
          </div>
        </div>
      )}
      {error && <Alert variant="error" onClose={() => setError('')}>{error}</Alert>}
      {showHistory && <LinkHistory kind={kind} id={item.id} />}
    </li>
  );
}

function LinksTab({ kind }) {
  const [statusFilter, setStatusFilter] = useState('pending_approval');
  const [page, setPage] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { limit: 100 };
      if (statusFilter) params.status = statusFilter;
      setPage(await institutionService.adminLinks(kind, params));
    } catch (err) {
      setError(apiError(err, 'Could not load requests.'));
    } finally {
      setLoading(false);
    }
  }, [kind, statusFilter]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Select id={`filter-${kind}`} containerClassName="sm:w-64" label="Show" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          {(kind === 'changes' ? CHANGE_FILTERS : STATUS_FILTERS).map((f) => (
            <option key={f.label} value={f.value}>{f.label}</option>
          ))}
        </Select>
        <Button variant="ghost" onClick={load} leftIcon={RefreshCw}>Refresh</Button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {loading ? (
        <p className="text-sm text-brand-muted">Loading...</p>
      ) : page.items.length === 0 ? (
        <div className={`${panel} text-sm text-brand-muted`}>Nothing here right now.</div>
      ) : (
        <>
          <p className="text-sm text-brand-muted">Showing {page.items.length} of {page.total}.</p>
          <ul className="divide-y divide-brand-border rounded-xl border border-brand-border bg-white">
            {page.items.map((item) => <DecisionRow key={item.id} item={item} kind={kind} onDecided={load} />)}
          </ul>
        </>
      )}
    </div>
  );
}

export default function AdminCollegesPage() {
  const [tab, setTab] = useState('colleges');
  const { confirm, confirmDialog } = useConfirmDialog();

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Colleges</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">
          Add colleges or approve requests from placement officers, then approve the students and staff who link to them.
        </p>
      </div>
      <div role="tablist" className="flex gap-1 border-b border-brand-border">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t.id
              ? 'border-brand-primary text-brand-primary' : 'border-transparent text-brand-muted hover:text-brand-text'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'colleges' && <CollegesTab confirm={confirm} />}
      {tab === 'requests' && <CollegeRequestsTab />}
      {tab === 'students' && <LinksTab key="students" kind="students" />}
      {tab === 'faculty' && <LinksTab key="faculty" kind="faculty" />}
      {tab === 'changes' && <LinksTab key="changes" kind="changes" />}
      {confirmDialog}
    </div>
  );
}
