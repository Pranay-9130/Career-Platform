import React, { useState } from 'react';
import { Button, Modal, Textarea } from '@/components/common';
import { projectReportService } from '@/services/projectReportService';
import { REPORT_REASONS, buildReportPayload, reportErrorMessage } from '@/utils/projectReports';

export default function ReportProjectModal({ isOpen, onClose, slug }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setReason('');
    setDetails('');
    setError('');
    setSent(false);
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    const payload = buildReportPayload(reason, details);
    if (!payload) {
      setError('Choose a reason.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await projectReportService.report(slug, payload);
      setSent(true);
    } catch (err) {
      setError(reportErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={close} title="Report this project" size="md">
      {sent ? (
        <div className="space-y-4">
          <p className="text-sm text-brand-text">Thanks. An admin will look at this project.</p>
          <div className="flex justify-end">
            <Button onClick={close}>Close</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-brand-text mb-1">What is wrong?</legend>
            {REPORT_REASONS.map((item) => (
              <label key={item.value} className="flex items-center gap-2 text-sm text-brand-text cursor-pointer">
                <input
                  type="radio"
                  name="report-reason"
                  value={item.value}
                  checked={reason === item.value}
                  onChange={() => setReason(item.value)}
                />
                {item.label}
              </label>
            ))}
          </fieldset>
          <Textarea
            label="Details (optional)"
            name="report-details"
            rows={3}
            maxLength={1000}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Links or anything that helps the admin check it"
          />
          {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button type="submit" variant="destructive" isLoading={busy}>Send report</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
