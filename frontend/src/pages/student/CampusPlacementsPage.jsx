import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CalendarClock, CheckCircle2, MapPin, Wallet } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import LinkButton from '@/components/common/LinkButton';
import { campusService } from '@/services/campusService';
import { mockTestService } from '@/services/mockTestService';
import { studentResultLabel } from '@/utils/mockTests';
import { apiError } from '@/utils/institutions';
import { RESULT_VIEW, formatDate, interestState } from '@/utils/campus';

function DriveCard({ drive, busy, onInterest, onWithdraw }) {
  const view = RESULT_VIEW[drive.result];
  const state = interestState(drive);
  return (
    <article className="rounded-xl border border-brand-border bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-slate-900">{drive.title}</h2>
          <p className="text-sm text-slate-600">{drive.company_name} · {drive.job_type}</p>
        </div>
        {view && <Badge variant={view.variant} size="sm">{view.label}</Badge>}
      </div>

      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
        {drive.location && <div className="flex items-center gap-1.5"><MapPin className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">Location</dt><dd>{drive.location}</dd></div>}
        {drive.compensation && <div className="flex items-center gap-1.5"><Wallet className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">Pay</dt><dd>{drive.compensation}</dd></div>}
        {drive.deadline && <div className="flex items-center gap-1.5"><CalendarClock className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">Deadline</dt><dd>Apply by {formatDate(drive.deadline)}</dd></div>}
      </dl>

      {drive.description && <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{drive.description}</p>}

      {drive.summary?.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold text-slate-900">Who can apply</h3>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {drive.summary.map((line) => <li key={line} className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">{line}</li>)}
          </ul>
        </div>
      )}

      {drive.reasons?.length > 0 && (
        <div className={`mt-4 rounded-lg p-3 text-sm ${drive.result === 'ineligible' ? 'bg-red-50 text-red-900' : 'bg-amber-50 text-amber-900'}`}>
          <p className="font-medium">{drive.result === 'ineligible' ? 'Why you are not eligible' : 'What is needed for this drive'}</p>
          <ul className="mt-1 list-disc pl-5">{drive.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          {drive.result === 'needs_review' && (
            <div className="mt-2 space-y-1.5">
              {drive.missing_fields?.length > 0 ? (
                <>
                  <p className="text-xs font-medium">Complete only these missing details:</p>
                  <div className="flex flex-wrap gap-2">
                    {drive.missing_fields.map((item) => {
                      const target = item.essential
                        ? '/placement-profile'
                        : `/placement-profile?mode=advanced&step=${item.step}`;
                      return (
                        <Link
                          key={item.field}
                          to={target}
                          className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                        >
                          Add {item.label}
                        </Link>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p>
                  Your details are saved and waiting for your placement team to verify them.
                  {' '}<Link to="/placement-profile" className="font-medium underline">Review your profile</Link>.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {drive.advanced_profile_complete === false && !drive.application && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-sm text-blue-950">
          <p>
            <strong>Advanced Profile required:</strong> Complete all 8 sections of your Advanced Placement Profile to apply and be shortlisted for campus drives.
          </p>
          <Link
            to="/placement-profile?mode=advanced"
            className="inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-primary/90"
          >
            Complete Advanced Profile
          </Link>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <span className="flex items-center gap-1.5 text-sm text-slate-700">
          {drive.application === 'shortlisted' && <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />}
          {state.label}
          {drive.outcome && <> · Outcome: {drive.outcome.replace('_', ' ')}</>}
        </span>
        {state.action === 'interest' && <Button onClick={() => onInterest(drive)} isLoading={busy === drive.id}>I&apos;m interested</Button>}
        {state.action === 'withdraw' && (
          <Button variant="outline" onClick={() => onWithdraw(drive)} isLoading={busy === drive.id}>Withdraw interest</Button>
        )}
      </div>
    </article>
  );
}

export default function CampusPlacementsPage() {
  const [data, setData] = useState(null);
  const [mockTests, setMockTests] = useState([]);
  const [openResultId, setOpenResultId] = useState(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  const load = useCallback(async () => {
    try {
      const res = await campusService.myDrives();
      setData(res);
      if (res?.linked) {
        setMockTests(await mockTestService.myTests().catch(() => []));
      }
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Could not load campus drives.') });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (drive, call, done) => {
    setBusy(drive.id);
    setMessage({ type: '', text: '' });
    try {
      await call(drive.id);
      setMessage({ type: 'success', text: done });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Something went wrong. Try again.') });
      // The server re-checks eligibility on every click, so show its latest answer.
      await load();
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Campus placements</h1>
        <p className="mt-1 text-sm text-slate-600">
          Drives your college runs for its students. Eligibility is checked from your verified placement profile.
        </p>
      </div>

      {message.text && <Alert variant={message.type} onClose={() => setMessage({ type: '', text: '' })}>{message.text}</Alert>}

      {!data && !message.text && <p className="text-sm text-slate-500">Loading...</p>}

      {data && !data.linked && (
        <div className="rounded-xl border border-brand-border bg-white p-6 text-center">
          <Building2 className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <h2 className="mt-2 text-base font-semibold text-slate-900">Link your college to see campus drives</h2>
          <p className="mt-1 text-sm text-slate-600">Once your college approves the link, its drives show here.</p>
          <LinkButton to="/my-college" className="mt-4">Link my college</LinkButton>
        </div>
      )}

      {data?.linked && (
        <>
          <p className="text-sm text-slate-700">College: <strong>{data.college}</strong></p>
          {data.drives.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
              No campus drives yet. Keep your <Link className="font-medium text-brand-primary underline" to="/placement-profile">placement profile</Link> complete so you are ready when one opens.
            </div>
          ) : (
            <div className="space-y-4">
              {data.drives.map((drive) => (
                <DriveCard key={drive.id} drive={drive} busy={busy}
                  onInterest={(d) => run(d, campusService.interest, `Interest sent for ${d.title}.`)}
                  onWithdraw={(d) => run(d, campusService.withdraw, 'Interest withdrawn.')} />
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500">
            Your placement team sees your interest and shortlists from the eligible list.
          </p>

          <section className="space-y-3 pt-4 border-t border-slate-200" aria-labelledby="mock-tests-heading">
            <h2 id="mock-tests-heading" className="text-lg font-semibold text-slate-900">Mock tests</h2>
            {mockTests.length === 0 ? (
              <p className="text-sm text-slate-600">No published mock tests for your cohort right now.</p>
            ) : (
              <div className="space-y-3">
                {mockTests.map((t) => {
                  const p = t.participant;
                  const resultLabel = studentResultLabel(p);
                  const published = p?.result_state === 'published';
                  return (
                    <article key={t.id} className="rounded-xl border border-brand-border bg-white p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-slate-900">{t.title}</h3>
                          <p className="text-xs text-slate-500 capitalize">
                            {t.mode} · {t.duration_minutes} mins · Max {t.max_score}{t.venue_or_link ? ` · ${t.venue_or_link}` : ''}
                          </p>
                        </div>
                        <Badge variant={published ? 'success' : 'secondary'} size="sm">{resultLabel}</Badge>
                      </div>
                      {t.description && <p className="text-sm text-slate-700">{t.description}</p>}
                      {t.instructions && <p className="text-xs text-slate-600">Instructions: {t.instructions}</p>}
                      <div className="flex flex-wrap items-center gap-2">
                        {!p && t.essential_profile_complete === false ? (
                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                            <span>
                              Complete your Essential Placement Profile to participate
                              {t.missing_essential?.length ? ` (missing: ${t.missing_essential.map((m) => m.label).join(', ')})` : ''}.
                            </span>
                            <Link to="/placement-profile" className="font-semibold text-amber-950 underline">
                              Complete Essential Profile
                            </Link>
                          </div>
                        ) : !p && (
                          <Button size="sm" isLoading={busy === `mock-${t.id}`} onClick={async () => {
                            setBusy(`mock-${t.id}`); setMessage({ type: '', text: '' });
                            try {
                              await mockTestService.accept(t.id);
                              setMessage({ type: 'success', text: `Accepted ${t.title}.` });
                              await load();
                            } catch (err) {
                              setMessage({ type: 'error', text: apiError(err, 'Could not accept mock test.') });
                            } finally { setBusy(''); }
                          }}>Accept & Participate</Button>
                        )}
                        {published && (
                          <Button size="sm" variant="outline" onClick={() => setOpenResultId(openResultId === t.id ? null : t.id)}>
                            {openResultId === t.id ? 'Hide Result' : 'View Result & Review'}
                          </Button>
                        )}
                      </div>
                      {published && openResultId === t.id && (
                        <div className="rounded-lg bg-slate-50 p-4 text-sm space-y-1.5 border border-slate-200">
                          <p><strong>Attendance:</strong> <span className="capitalize">{p.status}</span></p>
                          {p.status !== 'absent' && <p><strong>Overall score:</strong> {resultLabel}</p>}
                          {p.review && <p><strong>Faculty review:</strong> {p.review}</p>}
                          {p.feedback && <p><strong>Feedback:</strong> {p.feedback}</p>}
                          {p.weak_areas && <p><strong>Weak areas:</strong> {p.weak_areas}</p>}
                          {p.improvements && <p><strong>Areas to improve:</strong> {p.improvements}</p>}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
