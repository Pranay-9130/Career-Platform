import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import { PROFILE_STATUS_META, VERIFICATION_STATUS_LABELS, displayValue } from '@/utils/placementProfile';
import { VERIFIABLE, verifiableNow } from '@/utils/campus';
import { ChangeList } from '../placement/shared';

const panel = 'rounded-xl border border-brand-border bg-white';

/** Placement staff view of one student's placement profile: verify academic details field by field. */
export default function StudentReviewPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const load = useCallback(async () => {
    try {
      const next = await campusService.studentProfile(id);
      setData(next);
      setPicked([]);
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Could not load this student.') });
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const verify = async () => {
    setBusy(true);
    try {
      await campusService.verify(id, picked);
      setMessage({ type: 'success', text: `${picked.length} detail${picked.length === 1 ? '' : 's'} verified. Open drives were checked again.` });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Could not verify.') });
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return <div className="max-w-4xl mx-auto">{message.text ? <Alert variant={message.type}>{message.text}</Alert> : <p className="text-sm text-slate-500">Loading...</p>}</div>;
  }

  const open = verifiableNow(data.values, data.verification);
  const toggle = (field) => setPicked((p) => (p.includes(field) ? p.filter((f) => f !== field) : [...p, field]));

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">{data.values.full_name}</h1>
        <p className="mt-1 text-sm text-slate-600">{data.email} · Full placement profile {data.progress.percent}% complete</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge variant={data.college_link?.status === 'approved' ? 'approved' : 'underReview'} size="sm">
            Membership: {(data.college_link?.status || 'none').replaceAll('_', ' ')}
          </Badge>
          <Badge variant={data.essential_complete ? 'approved' : 'underReview'} size="sm">
            Essential Profile: {data.essential_complete ? 'Completed' : 'Pending'}
          </Badge>
          <Badge variant={data.advanced_complete ? 'approved' : 'neutral'} size="sm">
            Advanced Profile: {data.advanced_complete ? 'Completed' : 'Incomplete'}
          </Badge>
          <Badge
            variant={
              data.verification_status === 'verified'
                ? 'approved'
                : data.verification_status === 'partially_verified' || data.verification_status === 'self_reported'
                  ? 'underReview'
                  : 'neutral'
            }
            size="sm"
          >
            Verification: {VERIFICATION_STATUS_LABELS[data.verification_status || 'none'] || 'Not verified yet'}
          </Badge>
        </div>
      </div>

      {message.text && <Alert variant={message.type} onClose={() => setMessage({ type: '', text: '' })}>{message.text}</Alert>}

      <section className={panel} aria-labelledby="academic-heading">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 id="academic-heading" className="text-base font-semibold text-slate-900">Academic details</h2>
            <p className="text-sm text-slate-600">Tick the details you checked against college records.</p>
          </div>
          <div className="flex gap-2">
            {open.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setPicked(picked.length === open.length ? [] : open)}>
                {picked.length === open.length ? 'Clear' : 'Select all'}
              </Button>
            )}
            <Button size="sm" leftIcon={ShieldCheck} disabled={!picked.length} isLoading={busy} onClick={verify}>Verify selected</Button>
          </div>
        </div>
        <ul className="divide-y divide-slate-100">
          {VERIFIABLE.map(([field, label]) => {
            const value = data.values[field];
            const verified = data.verification[field] === 'verified';
            const canPick = open.includes(field);
            return (
              <li key={field} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <input type="checkbox" aria-label={`Verify ${label}`} disabled={!canPick} checked={picked.includes(field)}
                  onChange={() => toggle(field)} className="h-4 w-4 rounded border-brand-border disabled:opacity-30" />
                <span className="w-48 shrink-0 text-slate-600">{label}</span>
                <span className="flex-1 font-medium text-slate-900">{displayValue(value)}</span>
                {verified
                  ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verified</span>
                  : value !== null && value !== undefined && <span className="text-xs text-slate-500">Self reported</span>}
              </li>
            );
          })}
        </ul>
      </section>

      {Object.values(data.values.resume_details || {}).some((items) => items.length) && (
        <section className={`${panel} p-5`} aria-labelledby="resume-details-heading">
          <h2 id="resume-details-heading" className="font-semibold text-slate-900">Student-confirmed resume details</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {Object.entries(data.values.resume_details).filter(([, items]) => items.length).map(([key, items]) => (
              <div key={key}><h3 className="text-sm font-semibold capitalize text-slate-700">{key}</h3>
                <ul className="mt-1 list-disc space-y-1 break-words pl-5 text-sm text-slate-600">{items.map((item) => <li key={item}>{item}</li>)}</ul></div>
            ))}
          </div>
        </section>
      )}

      {data.pending_changes.length > 0 && (
        <section className={`${panel} p-5`} aria-labelledby="changes-heading">
          <h2 id="changes-heading" className="mb-3 text-base font-semibold text-slate-900">Changes waiting</h2>
          <ChangeList studentId={id} onDone={load} />
        </section>
      )}
    </div>
  );
}
