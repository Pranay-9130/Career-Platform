import React, { useEffect, useState } from 'react';
import Button from '@/components/common/Button';
import api from '@/services/api';
import { TEMPLATE_ACTIONS, previewTemplate, templateErrors } from '@/utils/emailTemplates';

function serverError(err) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg.replace(/^Value error, /, '');
  return 'Could not save the templates.';
}

/** Admin editor for the emails students get when a project is approved, rejected or sent back. */
export default function EmailTemplatesPanel() {
  const [templates, setTemplates] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/admin/email-templates')
      .then((response) => setTemplates(response.data))
      .catch(() => setError('Could not load the email templates.'));
  }, []);

  const errors = templateErrors(templates || {});

  const update = (action, field, value) => {
    setNotice('');
    setTemplates((prev) => ({ ...prev, [action]: { ...prev[action], [field]: value } }));
  };

  const save = async (event) => {
    event.preventDefault();
    setShowErrors(true);
    setNotice('');
    setError('');
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      const response = await api.put('/admin/email-templates', templates);
      setTemplates(response.data);
      setShowErrors(false);
      setNotice('Saved. The next decision email uses this text.');
    } catch (err) {
      setError(serverError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4" aria-labelledby="email-templates-heading">
      <div>
        <h2 id="email-templates-heading" className="font-bold text-base text-slate-900">Project decision emails</h2>
        <p className="text-sm text-slate-600 mt-1">
          Sent when you approve, reject or send back a project. Use {'{name}'} for the student and {'{project}'} for the
          project title. Reviewer notes are added below the opening line.
        </p>
      </div>

      {!templates && !error ? <p className="text-sm text-slate-500">Loading templates...</p> : null}

      {templates ? (
        <form onSubmit={save} className="space-y-5">
          {TEMPLATE_ACTIONS.map(({ id, label }) => {
            const subjectError = showErrors ? errors[`${id}.subject`] : null;
            const introError = showErrors ? errors[`${id}.intro`] : null;
            return (
              <fieldset key={id} className="space-y-2 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
                <legend className="text-sm font-semibold text-slate-800">{label}</legend>
                <label className="block text-sm text-slate-700 space-y-1">
                  <span className="block">Subject</span>
                  <input type="text" value={templates[id]?.subject || ''} maxLength={150}
                    onChange={(e) => update(id, 'subject', e.target.value)}
                    aria-invalid={Boolean(subjectError)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  {subjectError ? <span className="block text-xs text-red-600">{subjectError}</span> : null}
                </label>
                <label className="block text-sm text-slate-700 space-y-1">
                  <span className="block">Opening line</span>
                  <textarea rows={2} value={templates[id]?.intro || ''} maxLength={600}
                    onChange={(e) => update(id, 'intro', e.target.value)}
                    aria-invalid={Boolean(introError)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  {introError ? <span className="block text-xs text-red-600">{introError}</span> : null}
                </label>
                <p className="text-xs text-slate-500">
                  Preview: <span className="text-slate-700">{previewTemplate(templates[id]?.subject)}</span>
                </p>
              </fieldset>
            );
          })}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
          <div className="flex justify-end">
            <Button type="submit" isLoading={saving}>Save templates</Button>
          </div>
        </form>
      ) : error ? (
        <p role="alert" className="text-sm text-red-600">{error}</p>
      ) : null}
    </section>
  );
}
