import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import DriveMockTestsPanel from '@/components/placement/DriveMockTestsPanel';
import { AlertTriangle, Download, Pencil, RefreshCw } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import LinkButton from '@/components/common/LinkButton';
import Textarea from '@/components/common/Textarea';
import api from '@/services/api';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import {
  APPLICATION_LABELS,
  DRIVE_LISTS,
  DRIVE_STATUS_VIEW,
  OUTCOMES,
  RESULT_VIEW,
  cgpaText,
  formatDate,
  splitList,
} from '@/utils/campus';

const panel = 'rounded-xl border border-brand-border bg-white';

/** Pilot check: does the eligible list match the list the college made by hand? */
function CompareList({ id }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const rolls = splitList(text.replace(/\s+/g, ','));
    if (!rolls.length) return;
    setBusy(true);
    setError('');
    try {
      setResult(await campusService.compare(id, rolls));
    } catch (err) {
      setError(apiError(err, 'Could not compare the lists.'));
    } finally {
      setBusy(false);
    }
  };
  const Group = ({ title, rows }) => rows.length > 0 && (
    <div>
      <h4 className="text-xs font-semibold text-slate-900">{title} ({rows.length})</h4>
      <ul className="mt-1 space-y-1 text-xs text-slate-700">
        {rows.map((r) => <li key={r.roll_number}><strong>{r.roll_number}</strong>{r.name && ` ${r.name}`}: {r.reasons.join('; ') || 'Eligible'}</li>)}
      </ul>
    </div>
  );
  return (
    <details className={`${panel} p-5`}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">Compare with your own list</summary>
      <p className="mt-2 text-sm text-slate-600">Paste the roll numbers your team picked by hand. AspirePath shows where the two lists differ and why.</p>
      <Textarea label="Roll numbers" name="roll_numbers" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="21CS101, 21CS102" />
      <Button className="mt-3" size="sm" variant="outline" isLoading={busy} onClick={run} disabled={!text.trim()}>Compare</Button>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      {result && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-slate-800"><strong>{result.agreement_percent}%</strong> agreement. {result.agree} on both lists.</p>
          <Group title="Only on your list" rows={result.only_on_your_list} />
          <Group title="Only eligible here" rows={result.only_eligible_here} />
        </div>
      )}
    </details>
  );
}

function DrivePreparation({ id }) {
  const [checklist, setChecklist] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/placement-preparation/practice/faculty/drives/${id}`;
  useEffect(() => { api.get(path).then(({ data }) => { setChecklist(data.checklist.join('\n')); setReviewed(data.reviewed); }).catch(() => setMessage('Could not load preparation checklist.')); }, [id]);
  return <details className={`${panel} p-5`}>
    <summary className="font-semibold cursor-pointer">Drive preparation checklist</summary>
    <p className="text-sm text-slate-600 mt-2">{reviewed ? 'Eligible students see this list.' : 'Eligible students see this list, made from the posted role and skills. Edit and save it to replace it with your own.'} One activity per line.</p>
    <Textarea label="Checklist" rows={4} value={checklist} onChange={(event) => setChecklist(event.target.value)} />
    <Button size="sm" disabled={busy || !checklist.trim()} onClick={async () => {
      setBusy(true);
      try { await api.put(path, { checklist: checklist.split('\n').map((v) => v.trim()).filter(Boolean) }); setReviewed(true); setMessage('Checklist saved.'); }
      catch { setMessage('Could not save checklist.'); }
      finally { setBusy(false); }
    }}>Save checklist</Button>
    {message && <p role="status" className="text-sm mt-2">{message}</p>}
  </details>;
}

export default function DriveDetailPage() {
  const { id } = useParams();
  const [list, setList] = useState('eligible');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  // Switching lists or typing fast must not let an older answer replace a newer one.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const result = await campusService.driveStudents(id, list, search);
      if (ticket !== latest.current) return;
      setData(result);
    } catch (err) {
      if (ticket !== latest.current) return;
      setMessage({ type: 'error', text: apiError(err, 'Could not load the drive.') });
    }
  }, [id, list, search]);

  useEffect(() => {
    const handle = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(handle);
  }, [load, search]);

  useEffect(() => setSelected([]), [list]);

  const run = async (key, call, done) => {
    setBusy(key);
    setMessage({ type: '', text: '' });
    try {
      const result = await call();
      setMessage({ type: 'success', text: typeof done === 'function' ? done(result) : done });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Something went wrong. Try again.') });
    } finally {
      setBusy('');
    }
  };

  const exportList = async () => {
    setBusy('export');
    try {
      const { blob, filename } = await campusService.exportList(id, list, selected);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Could not export the list.') });
    } finally {
      setBusy('');
    }
  };

  if (!data) {
    return (
      <div className="max-w-6xl mx-auto pb-12">
        {message.text ? <Alert variant={message.type}>{message.text}</Alert> : <p className="text-sm text-slate-500">Loading...</p>}
      </div>
    );
  }

  const { drive, students } = data;
  const status = DRIVE_STATUS_VIEW[drive.status];
  const counts = drive.counts;
  const canShortlist = list === 'interested' && ['published', 'closed'].includes(drive.status);
  const pickable = canShortlist ? students.filter((s) => s.application === 'interested') : students;
  const canPick = (s) => !canShortlist || s.application === 'interested';
  const toggle = (userId) => setSelected((s) => (s.includes(userId) ? s.filter((x) => x !== userId) : [...s, userId]));
  const countFor = (value) => (value === 'all' ? counts.students : counts[value]);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{drive.title}</h1>
              <Badge variant={status.variant} size="sm">{status.label}</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {drive.company_name} · {drive.job_type}{drive.location && <> · {drive.location}</>}
              {drive.deadline && <> · Registration deadline {formatDate(drive.deadline)}</>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {['draft', 'published'].includes(drive.status) && (
              <LinkButton to={`/placement/drives/${id}/edit`} variant="outline" leftIcon={Pencil}>Edit</LinkButton>
            )}
            {drive.status === 'draft' && (
              <Button isLoading={busy === 'publish'} onClick={() => run('publish', () => campusService.action(id, 'publish'), 'Drive published. Eligible students can now see it.')}>
                Publish
              </Button>
            )}
            {drive.status === 'published' && (
              <>
                <Button variant="outline" leftIcon={RefreshCw} isLoading={busy === 'screen'}
                  onClick={() => run('screen', () => campusService.action(id, 'screen'), 'Screened again with the latest profiles.')}>
                  Screen again
                </Button>
                <Button variant="outline" isLoading={busy === 'close'}
                  onClick={() => window.confirm('Close this drive? Students can no longer show interest.') && run('close', () => campusService.action(id, 'close'), 'Drive closed.')}>
                  Close drive
                </Button>
                <Button variant="outline" isLoading={busy === 'cancel'}
                  onClick={() => {
                    const reason = window.prompt('Reason for cancelling this drive (required):');
                    if (reason && reason.trim()) run('cancel', () => campusService.action(id, 'cancel', { reason: reason.trim() }), 'Drive cancelled.');
                  }}>
                  Cancel drive
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {message.text && <Alert variant={message.type} onClose={() => setMessage({ type: '', text: '' })}>{message.text}</Alert>}

      <section className={`${panel} p-5`} aria-labelledby="rules-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="rules-heading" className="text-sm font-semibold text-slate-900">Rules (version {drive.criteria_version})</h2>
          <p className="text-xs text-slate-500">
            {drive.last_screened_at ? `Last screened ${formatDate(drive.last_screened_at)}` : 'Screened when you publish'}
          </p>
        </div>
        {drive.summary.length ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {drive.summary.map((line) => <li key={line} className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">{line}</li>)}
          </ul>
        ) : <p className="mt-2 text-sm text-slate-600">No rules: every linked student is eligible.</p>}
        {counts.flagged > 0 && (
          <p className="mt-3 flex items-center gap-1.5 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> {counts.flagged} interested student{counts.flagged === 1 ? '' : 's'} no longer match. Check them before shortlisting.
          </p>
        )}
      </section>

      <DrivePreparation id={id} />
      <DriveMockTestsPanel driveId={id} />
      {drive.status !== 'draft' && <CompareList id={id} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Student lists" className="flex flex-wrap gap-1.5">
          {DRIVE_LISTS.map((l) => (
            <button key={l.value} type="button" aria-current={list === l.value ? 'true' : undefined} onClick={() => setList(l.value)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium ${list === l.value
                ? 'border-brand-primary bg-brand-primary text-white' : 'border-brand-border bg-white text-slate-700 hover:bg-slate-50'}`}>
              {l.label} <span className="opacity-75">{countFor(l.value) ?? 0}</span>
            </button>
          ))}
        </nav>
        <div className="flex gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or roll" aria-label="Search name or roll"
            className="w-48 rounded-lg border border-brand-border px-3 py-2 text-sm focus:border-brand-primary focus:outline-none" />
          <Button variant="outline" leftIcon={Download} isLoading={busy === 'export'} onClick={exportList}>
            {selected.length ? `Export ${selected.length} selected` : 'Export CSV'}
          </Button>
        </div>
      </div>

      {pickable.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm">
          <span>{selected.length} selected</span>
          <Button size="sm" variant="ghost" onClick={() => setSelected(selected.length === pickable.length ? [] : pickable.map((s) => s.user_id))}>
            {selected.length === pickable.length ? 'Clear' : canShortlist ? 'Select all interested' : 'Select all'}
          </Button>
          {canShortlist && (<>
          <Button size="sm" disabled={!selected.length} isLoading={busy === 'shortlist'}
            onClick={() => run('shortlist', () => campusService.shortlist(id, selected), (r) => {
              setSelected([]);
              return r.skipped.length
                ? `${r.shortlisted} shortlisted. ${r.skipped.length} skipped: ${r.skipped.map((s) => `${s.name || 'a student'} (${s.reasons.join('; ')})`).join(', ')}`
                : `${r.shortlisted} shortlisted.`;
            })}>
            Approve shortlist
          </Button>
          <span className="text-xs text-slate-500">Each student is checked again before they are shortlisted.</span>
          </>)}
          {!canShortlist && <span className="text-xs text-slate-500">Pick students to export only them.</span>}
        </div>
      )}

      <div className={`${panel} overflow-x-auto`}>
        <table className="w-full min-w-[720px] text-left text-sm">
          <caption className="sr-only">Students in this list</caption>
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>
              <th scope="col" className="w-10 px-4 py-2.5"><span className="sr-only">Select</span></th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Student</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Branch, batch</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">CGPA</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Result</th>
              <th scope="col" className="px-4 py-2.5 font-semibold">Interest</th>
              {list === 'shortlisted' && <th scope="col" className="px-4 py-2.5 font-semibold">Outcome</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {students.map((s) => {
              const view = RESULT_VIEW[s.result];
              return (
                <tr key={s.user_id} className="align-top">
                  {(
                    <td className="px-4 py-3">
                      {canPick(s) && (
                        <input type="checkbox" aria-label={`Select ${s.name}`} checked={selected.includes(s.user_id)}
                          onChange={() => toggle(s.user_id)} className="h-4 w-4 rounded border-brand-border" />
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3"><p className="font-medium text-slate-900">{s.name}</p><p className="text-xs text-slate-500">{s.roll_number}</p></td>
                  <td className="px-4 py-3">{s.branch || 'Not given'}{s.batch && `, ${s.batch}`}</td>
                  <td className="px-4 py-3">{cgpaText(s)}</td>
                  <td className="px-4 py-3">
                    {view ? <Badge variant={view.variant} size="sm">{view.label}</Badge> : <span className="text-slate-500">Not screened</span>}
                    {s.override_result && <p className="mt-1 text-xs text-blue-700">Override: {s.override_reason} (was {s.original_result})</p>}
                    {s.reasons.length > 0 && <ul className="mt-1 space-y-0.5 text-xs text-slate-600">{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
                    {['published', 'closed'].includes(drive.status) && (
                      <button type="button" className="mt-1 block text-xs text-blue-700 hover:underline"
                        onClick={() => {
                          const next = window.prompt('Override eligibility (eligible, ineligible, or needs_review):', s.result || 'eligible');
                          if (!next || !['eligible', 'ineligible', 'needs_review'].includes(next.trim())) return;
                          const reason = window.prompt('Reason for manual override (required):');
                          if (reason && reason.trim()) run(`override-${s.user_id}`, () => campusService.overrideEligibility(id, { user_id: s.user_id, result: next.trim(), reason: reason.trim() }), 'Manual override saved.');
                        }}>
                        Override
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {s.application ? APPLICATION_LABELS[s.application] : <span className="text-slate-400">None</span>}
                    {s.flagged && <p className="mt-1 text-xs text-amber-800">No longer matches: {s.review_note}</p>}
                  </td>
                  {list === 'shortlisted' && (
                    <td className="px-4 py-3">
                      <select aria-label={`Outcome for ${s.name}`} value={s.outcome || ''}
                        onChange={(e) => run(`outcome-${s.user_id}`, () => campusService.setOutcome(id, s.user_id, e.target.value), 'Outcome saved.')}
                        className="rounded-lg border border-brand-border px-2 py-1.5 text-sm">
                        {OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {students.length === 0 && (
          <p className="p-4 text-sm text-slate-600">
            {drive.status === 'draft' && list !== 'all' ? 'Publish the drive to screen students.' : 'No students in this list.'}
          </p>
        )}
      </div>
    </div>
  );
}
