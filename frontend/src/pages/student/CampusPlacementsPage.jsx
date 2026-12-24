import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, BriefcaseBusiness, Building2, CalendarClock, CheckCircle2, ChevronDown, ClipboardList, FileCheck2, MapPin, ShieldCheck, Wallet } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import LinkButton from '@/components/common/LinkButton';
import { campusService } from '@/services/campusService';
import { mockTestService } from '@/services/mockTestService';
import { placementProfileService } from '@/services/placementProfileService';
import { studentResultLabel } from '@/utils/mockTests';
import { apiError } from '@/utils/institutions';
import { RESULT_VIEW, campusDashboardView, formatDate, interestState } from '@/utils/campus';
import { profileStatusView } from '@/utils/placementProfile';

function DriveCard({ drive, busy, onInterest, onWithdraw }) {
  const view = RESULT_VIEW[drive.result];
  const state = interestState(drive);
  return (
    <article className="border-b border-slate-100 p-4 last:border-b-0 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-brand-primary"><Building2 className="h-4 w-4" aria-hidden="true" /> {drive.company_name}</div>
          <h3 className="mt-1 text-base font-semibold text-slate-900">{drive.title}</h3>
          <p className="text-xs text-slate-600">{drive.job_type}</p>
        </div>
        {view && <Badge variant={view.variant} size="sm">{view.label}</Badge>}
      </div>

      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
        {drive.location && <div className="flex items-center gap-1.5"><MapPin className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">Location</dt><dd>{drive.location}</dd></div>}
        {drive.compensation && <div className="flex items-center gap-1.5"><Wallet className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">Pay</dt><dd>{drive.compensation}</dd></div>}
        {drive.deadline && <div className="flex items-center gap-1.5"><CalendarClock className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">Deadline</dt><dd>Apply by {formatDate(drive.deadline)}</dd></div>}
      </dl>

      {(drive.description || drive.summary?.length > 0) && <details className="mt-3">
        <summary className="flex cursor-pointer items-center gap-1 text-sm font-medium text-brand-primary">Drive details <ChevronDown className="h-4 w-4" /></summary>
        {drive.description && <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{drive.description}</p>}
        {drive.summary?.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold text-slate-900">Who can apply</h3>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {drive.summary.map((line) => <li key={line} className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">{line}</li>)}
          </ul>
        </div>
        )}
      </details>}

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
  const [profile, setProfile] = useState(null);
  const [mockTests, setMockTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [profileError, setProfileError] = useState('');
  const [mockError, setMockError] = useState('');
  const [filter, setFilter] = useState('open');
  const [openResultId, setOpenResultId] = useState(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  const load = useCallback(async () => {
    setLoading(true); setLoadError(''); setProfileError(''); setMockError('');
    await Promise.all([
      placementProfileService.getState().then(setProfile).catch((err) => setProfileError(apiError(err, 'Could not load your placement profile.'))),
      campusService.myDrives().then(async (res) => {
        setData(res);
        if (res?.linked) {
          try { setMockTests(await mockTestService.myTests()); }
          catch (err) { setMockError(apiError(err, 'Could not load mock tests.')); }
        } else setMockTests([]);
      }).catch((err) => setLoadError(apiError(err, 'Could not load campus drives.'))),
    ]);
    setLoading(false);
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

  const view = profileStatusView(profile);
  const drives = data?.drives || [];
  const dashboard = campusDashboardView(drives);
  const { open: active, eligible, applications, shortlisted, upcomingRounds } = dashboard;
  const visibleDrives = dashboard[filter] || active;
  const linkLabels = { none: 'College not linked', pending_email: 'Confirm college email', pending_approval: 'College review pending', rejected: 'Link needs attention', revoked: 'College link removed', college_paused: 'College placements paused' };
  const linkLabel = data?.linked ? 'College linked' : linkLabels[data?.link_state] || 'College not linked';
  const empty = (Icon, title, text) => <div className="px-5 py-9 text-center"><Icon className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" /><h3 className="mt-2 text-sm font-semibold text-slate-800">{title}</h3><p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{text}</p></div>;
  const tabs = [['open', 'Active drives', active.length], ['eligible', 'Eligible', eligible.length], ['applications', 'Applications', applications.length], ['shortlisted', 'Shortlisted', shortlisted.length], ['all', 'All drives', drives.length]];

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Campus placements</h1><p className="mt-1 text-sm text-slate-600">Your college opportunities, applications and placement preparation.</p></div>
      </header>
      {message.text && <Alert variant={message.type} onClose={() => setMessage({ type: '', text: '' })}>{message.text}</Alert>}
      {(loadError || profileError) && <Alert variant="error">{loadError || profileError} <Button size="sm" variant="outline" onClick={load}>Retry</Button></Alert>}
      {loading && !data && <div role="status" className="space-y-4"><span className="sr-only">Loading campus placements</span><div className="h-44 animate-pulse rounded-xl bg-slate-100" /><div className="h-28 animate-pulse rounded-xl bg-slate-100" /></div>}
      {data && <>
        <section className="overflow-hidden rounded-2xl border border-brand-border bg-white" aria-label="Your placement readiness">
          <div className="grid gap-5 bg-brand-veryLight p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-brand-primary"><ShieldCheck className="h-5 w-5" aria-hidden="true" /> College and verification</div>
              <h2 className="break-words text-xl font-bold text-slate-900">{data.college || 'Connect with your college'}</h2>
              <div className="flex flex-wrap gap-2"><Badge variant={data.linked ? 'approved' : 'underReview'}>{linkLabel}</Badge>{view && <Badge variant={view.verificationStatus === 'verified' ? 'approved' : 'neutral'}>{view.verificationStatus === 'verified' && !view.essentialComplete ? 'Provided details verified' : view.verificationLabel}</Badge>}</div>
              {!data.linked && <LinkButton to="/my-college" rightIcon={ArrowRight} size="sm">{data.link_state === 'none' ? 'Link my college' : 'View college link'}</LinkButton>}
            </div>
            <div className="rounded-xl bg-white p-4 ring-1 ring-brand-border">
              <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-sm font-semibold text-slate-900"><FileCheck2 className="h-5 w-5 text-brand-primary" aria-hidden="true" /> Placement profile</div>{view && <span className="text-xl font-bold text-brand-primary">{view.percent}%</span>}</div>
              {view ? <><div role="progressbar" aria-label={view.progressLabel} aria-valuenow={view.percent} aria-valuemin={0} aria-valuemax={100} className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-primary" style={{ width: `${view.percent}%` }} /></div>
                <p className="mt-2 text-xs text-slate-600">{view.progressLabel}{view.next && ` · ${view.next}`}</p>
                <LinkButton to={view.to} className="mt-4 w-full sm:w-auto" size="sm" rightIcon={ArrowRight}>{view.action}</LinkButton></> : <p className="mt-3 text-sm text-slate-500">{profileError ? 'Profile status unavailable' : 'Loading your progress…'}</p>}
            </div>
          </div>
          {data.linked && <div className="grid grid-cols-2 divide-x divide-slate-100 border-t border-slate-100 sm:grid-cols-4">
            {[[BriefcaseBusiness, 'Active drives', active.length, 'open'], [CheckCircle2, 'Eligible', eligible.length, 'eligible'], [ClipboardList, 'Applications', applications.length, 'applications'], [ShieldCheck, 'Shortlisted', shortlisted.length, 'shortlisted']].map(([Icon, label, count, target]) => <button key={label} type="button" onClick={() => { setFilter(target); document.getElementById('opportunities')?.scrollIntoView({ behavior: 'smooth' }); }} className="flex items-center gap-3 p-4 text-left hover:bg-slate-50 sm:p-5"><Icon className="h-5 w-5 shrink-0 text-brand-primary" aria-hidden="true" /><span><span className="block text-xl font-bold tabular-nums text-slate-900">{count}</span><span className="text-xs text-slate-600">{label}</span></span></button>)}
          </div>}
        </section>
        {data.linked ? <>
          <nav aria-label="Campus sections" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 text-sm font-medium">
            {[[BriefcaseBusiness, 'Opportunities', 'opportunities'], [ClipboardList, 'My applications', 'opportunities'], [CalendarClock, 'Tests & interviews', 'schedule'], [Bell, 'Announcements', 'announcements']].map(([Icon, label, id]) => <a key={label} href={`#${id}`} onClick={() => id === 'opportunities' && setFilter(label === 'My applications' ? 'applications' : 'open')} className="flex items-center gap-2 rounded-lg px-3 py-2 text-slate-700 hover:bg-brand-veryLight hover:text-brand-primary"><Icon className="h-4 w-4" aria-hidden="true" />{label}</a>)}
          </nav>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.76fr)]">
            <section id="opportunities" className="scroll-mt-24 overflow-hidden rounded-xl border border-brand-border bg-white" aria-labelledby="opportunities-heading">
              <div className="space-y-3 border-b border-slate-100 px-4 pt-5 sm:px-5">
                <h2 id="opportunities-heading" className="text-lg font-bold text-slate-900">Opportunities</h2>
                <div role="group" aria-label="Filter campus opportunities" className="flex flex-wrap gap-1.5 pb-3">{tabs.map(([key, label, count]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${filter === key ? 'bg-brand-primary text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{label} <span className="opacity-80">{count}</span></button>)}</div>
              </div>
              {visibleDrives.length ? visibleDrives.map((drive) => <DriveCard key={drive.id} drive={drive} busy={busy} onInterest={(d) => run(d, campusService.interest, `Interest sent for ${d.title}.`)} onWithdraw={(d) => run(d, campusService.withdraw, 'Interest withdrawn.')} />) : empty(BriefcaseBusiness, filter === 'applications' ? 'No applications yet' : filter === 'eligible' ? 'No eligible drives right now' : 'No drives available', filter === 'applications' ? 'Your registrations, shortlists and application outcomes appear here.' : 'New opportunities will appear as your college publishes them.')}
            </section>
            <div className="min-w-0 space-y-6">
            <section id="schedule" className="scroll-mt-24 overflow-hidden rounded-xl border border-brand-border bg-white" aria-labelledby="mock-tests-heading">
              <div className="flex items-center gap-2 border-b border-slate-100 p-4 sm:p-5"><CalendarClock className="h-5 w-5 text-brand-primary" aria-hidden="true" /><h2 id="mock-tests-heading" className="text-lg font-bold text-slate-900">Tests & interviews</h2></div>
              {upcomingRounds.length > 0 && <div className="divide-y divide-slate-100 border-b border-slate-100">{upcomingRounds.map((round) => <div key={`${round.drive.id}-${round.index}`} className="p-4 sm:p-5"><p className="font-semibold text-slate-900">{round.name || 'Drive round'}</p><p className="text-sm text-slate-600">{round.drive.company_name} · {round.drive.title}</p><p className="mt-1 break-words text-xs text-slate-500">{formatDate(round.schedule) || 'Schedule to be announced'}{round.venue_or_link && ` · ${round.venue_or_link}`}</p></div>)}</div>}
              {mockError ? <div className="p-4"><Alert variant="error">{mockError} <Button size="sm" variant="outline" onClick={load}>Retry</Button></Alert></div> : loading && !mockTests.length ? <p className="p-5 text-sm text-slate-500" role="status">Loading mock tests…</p> : mockTests.length === 0 ? empty(CalendarClock, 'No mock tests scheduled', 'Published tests and interview rounds will appear here.') : (
              <div className="divide-y divide-slate-100">
                {mockTests.map((t) => {
                  const p = t.participant;
                  const resultLabel = studentResultLabel(p);
                  const published = p?.result_state === 'published';
                  return (
                    <article key={t.id} className="space-y-3 p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-slate-900">{t.title}</h3>
                          <p className="text-xs text-slate-500 capitalize">
                            {t.mode} · {t.duration_minutes} mins · Max {t.max_score}{t.venue_or_link ? ` · ${t.venue_or_link}` : ''}
                          </p>
                          {t.start_at && <p className="mt-1 text-xs font-medium text-slate-600">{formatDate(t.start_at)}</p>}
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
                        ) : (t.can_accept ?? !p) && (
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
            <section id="announcements" className="scroll-mt-24 overflow-hidden rounded-xl border border-brand-border bg-white" aria-labelledby="announcements-heading">
              <div className="flex items-center gap-2 border-b border-slate-100 p-4 sm:p-5"><Bell className="h-5 w-5 text-brand-primary" aria-hidden="true" /><h2 id="announcements-heading" className="text-lg font-bold text-slate-900">College announcements</h2></div>
              {(data.announcements || []).length ? <ul className="divide-y divide-slate-100">{data.announcements.map((notice) => <li key={notice.id} className="p-4 sm:p-5"><p className="text-sm font-semibold text-slate-900">{notice.title}</p><p className="mt-1 break-words text-sm text-slate-600">{notice.message}</p><p className="mt-2 text-xs text-slate-500">{formatDate(notice.created_at)}</p></li>)}</ul> : empty(Bell, 'No announcements yet', 'Your college placement updates will be shown here.')}
            </section>
            </div>
          </div>
        </> : <section className="rounded-xl border border-brand-border bg-white">{empty(Building2, 'Campus opportunities unlock after college linking', 'Verify your college email or authorized roster to see drives, mock tests, applications and announcements.')}</section>}
      </>}
    </div>
  );
}
