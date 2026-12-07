import React, { useCallback, useEffect, useState } from 'react';
import { Mail, Send, RefreshCw, Users, AlertCircle } from 'lucide-react';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Modal from '@/components/common/Modal';
import EmailTemplatesPanel from '@/components/admin/EmailTemplatesPanel';
import { adminToolsService } from '@/services/adminToolsService';
import {
  MAX_BODY_CHARS,
  audiencePayload,
  campaignProgress,
  campaignStatusLabel,
  describeAudience,
  formatAuditTime,
  isCampaignActive,
  studentCount,
  validateEmailDraft,
} from '@/utils/adminEmail';

const STATUS_TONE = {
  queued: 'bg-slate-100 text-slate-700',
  sending: 'bg-blue-50 text-blue-700',
  sent: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
};

export default function AdminEmailPage() {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [graduationYear, setGraduationYear] = useState('');
  const [recipients, setRecipients] = useState(null);
  const [counting, setCounting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [campaigns, setCampaigns] = useState([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(true);

  const loadCampaigns = useCallback(async () => {
    try {
      const data = await adminToolsService.getEmailCampaigns();
      setCampaigns(data?.items || []);
    } catch {
      setError('Could not load sent emails.');
    } finally {
      setLoadingCampaigns(false);
    }
  }, []);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  // Refresh while an email is still going out.
  useEffect(() => {
    if (!campaigns.some(isCampaignActive)) return undefined;
    const timer = setInterval(loadCampaigns, 5000);
    return () => clearInterval(timer);
  }, [campaigns, loadCampaigns]);

  // Recount whenever the audience changes.
  useEffect(() => {
    let active = true;
    setCounting(true);
    const timer = setTimeout(async () => {
      try {
        const data = await adminToolsService.previewEmailAudience(audiencePayload({ verifiedOnly, graduationYear }));
        if (active) setRecipients(data?.recipients ?? 0);
      } catch {
        if (active) setRecipients(null);
      } finally {
        if (active) setCounting(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [verifiedOnly, graduationYear]);

  const openConfirm = (e) => {
    e.preventDefault();
    setNotice('');
    const problem = validateEmailDraft({ subject, body });
    if (problem) {
      setError(problem);
      return;
    }
    if (!recipients) {
      setError('No students match this audience.');
      return;
    }
    setError('');
    setConfirmOpen(true);
  };

  const handleSend = async () => {
    setSending(true);
    try {
      const campaign = await adminToolsService.sendEmail({
        subject: subject.trim(),
        body: body.trim(),
        audience: audiencePayload({ verifiedOnly, graduationYear }),
      });
      setConfirmOpen(false);
      setSubject('');
      setBody('');
      setNotice(`Sending to ${studentCount(campaign.total)}. Progress shows below.`);
      await loadCampaigns();
    } catch (err) {
      setConfirmOpen(false);
      setError(err?.response?.data?.detail || 'Could not send the email. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div>
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-xl bg-blue-50 text-blue-600">
            <Mail className="w-5 h-5" />
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Email students</h1>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Send one plain email to a group of students. Students who turned these emails off are skipped.
        </p>
      </div>

      <form onSubmit={openConfirm} className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2 cursor-pointer">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-primary"
            />
            Only students with a verified email
          </label>
          <Input
            label="Graduation year (optional)"
            id="email-graduation-year"
            inputMode="numeric"
            placeholder="For example 2026"
            value={graduationYear}
            onChange={(e) => setGraduationYear(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
          />
        </div>

        <p className="flex items-center gap-2 text-xs text-slate-600" role="status">
          <Users className="w-4 h-4 text-slate-400" />
          {counting || recipients === null ? 'Counting students...' : `${studentCount(recipients)} will get this email`}
        </p>

        <Input
          label="Subject"
          id="email-subject"
          maxLength={200}
          value={subject}
          onChange={(e) => { setSubject(e.target.value); setError(''); }}
        />
        <div>
          <label htmlFor="email-body" className="block text-xs font-semibold text-brand-text mb-1.5">Message</label>
          <textarea
            id="email-body"
            rows={9}
            maxLength={MAX_BODY_CHARS}
            value={body}
            onChange={(e) => { setBody(e.target.value); setError(''); }}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            placeholder="Plain text. Leave a blank line between paragraphs."
          />
          <p className="text-[11px] text-slate-400 text-right">{body.length} / {MAX_BODY_CHARS}</p>
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-600 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </p>
        )}
        {notice && <p role="status" className="text-xs text-emerald-700">{notice}</p>}

        <div className="flex justify-end">
          <Button type="submit" variant="primary" size="md" leftIcon={Send}>Review and send</Button>
        </div>
      </form>

      <EmailTemplatesPanel />

      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-3" aria-labelledby="sent-emails-heading">
        <div className="flex items-center justify-between">
          <h2 id="sent-emails-heading" className="font-bold text-base text-slate-900">Sent emails</h2>
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={loadCampaigns}>Refresh</Button>
        </div>
        {loadingCampaigns ? (
          <p className="text-xs text-slate-500">Loading...</p>
        ) : campaigns.length === 0 ? (
          <p className="text-xs text-slate-500">No emails sent yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {campaigns.map((c) => (
              <li key={c.id} className="py-3 flex flex-wrap items-center gap-3 text-xs">
                <span className={`rounded-lg px-2 py-1 font-semibold ${STATUS_TONE[c.status] || STATUS_TONE.queued}`}>
                  {campaignStatusLabel(c.status)}
                </span>
                <div className="flex-1 min-w-[12rem]">
                  <p className="font-semibold text-slate-800">{c.subject}</p>
                  <p className="text-slate-500">
                    {describeAudience(c.audience)}, {formatAuditTime(c.created_at)}
                  </p>
                </div>
                <span className="text-slate-600">{campaignProgress(c)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal isOpen={confirmOpen} onClose={() => !sending && setConfirmOpen(false)} title="Send this email?">
        <div className="space-y-4 text-sm text-slate-700">
          <p>
            <strong>{studentCount(recipients)}</strong> ({describeAudience(audiencePayload({ verifiedOnly, graduationYear }))})
            will get <strong>{subject.trim()}</strong>. This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="md" onClick={() => setConfirmOpen(false)} disabled={sending}>Cancel</Button>
            <Button variant="primary" size="md" onClick={handleSend} isLoading={sending} leftIcon={Send}>
              Send to {studentCount(recipients)}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
