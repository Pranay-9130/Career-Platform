import React, { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import Button from '@/components/common/Button';
import { useConfirmDialog } from '@/components/common/ConfirmDialog';
import { jobApplicantService } from '@/services/jobApplicantService';
import { formatAuditTime, isCampaignActive } from '@/utils/adminEmail';
import { announceQuestion, announcementRows, recipientSummary, studentsReached } from '@/utils/jobApplicants';

const POLL_MS = 5000;

const errorText = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  return typeof detail === 'string' && detail ? detail : fallback;
};

/** Tell students about a job once, in the app and by email. */
export default function JobAnnouncementCard({ jobId }) {
  const { confirm, confirmDialog } = useConfirmDialog();
  const [eligibleOnly, setEligibleOnly] = useState(true);
  const [channels, setChannels] = useState({ inApp: true, email: true });
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async (signal) => {
    try {
      setState(await jobApplicantService.announcement(jobId, eligibleOnly, signal));
      setError('');
    } catch (err) {
      if (!signal?.aborted) setError(errorText(err, 'Could not load the announcement.'));
    }
  }, [jobId, eligibleOnly]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // While the email is going out, check back now and then for the sent and failed counts.
  useEffect(() => {
    if (!isCampaignActive(state?.announcement?.email)) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => load(controller.signal), POLL_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [state, load]);

  const announce = async () => {
    if (!(await confirm(announceQuestion(studentsReached(state.recipients, channels))))) return;
    setSending(true);
    setError('');
    try {
      await jobApplicantService.announce(jobId, { ...channels, eligibleOnly });
      await load();
    } catch (err) {
      const message = errorText(err, 'Could not notify students.');
      await load();
      setError(message);
    } finally {
      setSending(false);
    }
  };

  const setChannel = (name) => (event) => setChannels((prev) => ({ ...prev, [name]: event.target.checked }));
  const announced = state?.announcement;
  const nothingChosen = !channels.inApp && !channels.email;
  const reach = state ? studentsReached(state.recipients, channels) : 0;

  return (
    <section aria-labelledby="announce-heading" className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex items-start gap-3">
        <Bell className="w-5 h-5 text-brand-primary mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <h2 id="announce-heading" className="text-base font-semibold text-slate-900">Notify students</h2>
          <p className="text-sm text-slate-600">Tell students about this job in the app and by email. Each job can be announced once.</p>
        </div>
      </div>

      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null}

      {!state ? (
        error ? null : <p className="text-sm text-slate-500">Loading...</p>
      ) : announced ? (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
          {announcementRows(announced, formatAuditTime).map((row) => (
            <div key={row.label} className="flex justify-between gap-3 border-b border-slate-100 pb-1.5">
              <dt className="text-slate-500">{row.label}</dt>
              <dd className="text-right font-medium text-slate-900">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : !state.can_announce ? (
        <p className="text-sm text-slate-600">{state.reason}</p>
      ) : (
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-900 mb-1">Send as</legend>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={channels.inApp} onChange={setChannel('inApp')} className="rounded border-slate-300" />
              In-app notification
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={channels.email} onChange={setChannel('email')} className="rounded border-slate-300" />
              Email, except to students who turned off admin emails
            </label>
          </fieldset>

          {state.batches.length ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-900 mb-1">Who</legend>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="radio" name="announce-audience" checked={eligibleOnly} onChange={() => setEligibleOnly(true)} />
                Only the eligible batches ({state.batches.join(', ')})
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="radio" name="announce-audience" checked={!eligibleOnly} onChange={() => setEligibleOnly(false)} />
                Every student
              </label>
            </fieldset>
          ) : (
            <p className="text-sm text-slate-600">This job is open to every batch, so it goes to every student.</p>
          )}

          <p className="text-sm text-slate-700" aria-live="polite">
            {nothingChosen ? 'Choose in-app, email or both.' : `${recipientSummary(state.recipients, channels)}.`}
          </p>
          <Button leftIcon={Bell} isLoading={sending} disabled={nothingChosen || !reach} onClick={announce}>
            Notify students
          </Button>
        </div>
      )}

      {confirmDialog}
    </section>
  );
}
