import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Modal, Skeleton } from '@/components/common';
import { apiErrorMessage, resumeBuilderService } from '@/services/resumeBuilderService';
import { mergeImport } from '@/utils/resumeDocument';

function Check({ checked, onChange, children, disabled = false }) {
  return (
    <label className={`flex items-start gap-3 rounded-lg border border-slate-200 p-3 ${disabled ? 'opacity-50' : 'hover:bg-slate-50 cursor-pointer'}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-primary focus:ring-brand-primary"
      />
      <span className="min-w-0 text-sm text-slate-800">{children}</span>
    </label>
  );
}

/**
 * Lets a student pull details from their profile and submitted projects.
 * Only empty fields are filled, so nothing they typed is replaced.
 */
export default function ImportModal({ isOpen, onClose, resume, onApply }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [choices, setChoices] = useState({ personal: true, summary: true, education: true, skills: true });
  const [projectIds, setProjectIds] = useState([]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    resumeBuilderService
      .importData()
      .then((d) => {
        if (cancelled) return;
        setData(d);
        const have = new Set((resume.projects || []).map((p) => (p.name || '').trim().toLowerCase()));
        setProjectIds((d.projects || []).filter((p) => !have.has(p.name.trim().toLowerCase())).map((p) => p.id));
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(err, 'Could not load your profile.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // Load once per open; the resume is read only to preselect new projects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const set = (key) => (value) => setChoices((c) => ({ ...c, [key]: value }));
  const toggleProject = (id) => (value) =>
    setProjectIds((ids) => (value ? [...new Set([...ids, id])] : ids.filter((x) => x !== id)));

  const apply = () => {
    onApply(mergeImport(resume, data, { ...choices, projectIds }));
    onClose();
  };

  const p = data?.personal_info || {};
  const contactPreview = [p.full_name, p.email, p.github].filter(Boolean).join(', ');
  const nothingToImport =
    data &&
    !contactPreview &&
    !data.summary &&
    !(data.education || []).length &&
    !(data.skills || []).length &&
    !(data.projects || []).length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="Import from your profile"
      description="Empty fields are filled in. Anything you already typed stays as it is."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={!data || loading || nothingToImport}>
            Import selected
          </Button>
        </div>
      }
    >
      {loading ? (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : error ? (
        <Alert variant="error">{error}</Alert>
      ) : nothingToImport ? (
        <p className="text-sm text-slate-600">
          Your profile is empty so far. <Link to="/profile" className="text-brand-primary underline">Fill in your profile</Link> or{' '}
          <Link to="/projects/submit" className="text-brand-primary underline">add a project</Link>, then import again.
        </p>
      ) : data ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <Check checked={choices.personal} onChange={set('personal')} disabled={!contactPreview}>
              <span className="font-medium">Contact details</span>
              {contactPreview ? <span className="block text-xs text-slate-500 truncate">{contactPreview}</span> : null}
            </Check>
            <Check checked={choices.summary} onChange={set('summary')} disabled={!data.summary}>
              <span className="font-medium">Summary from your bio</span>
              {!data.summary ? (
                <span className="block text-xs text-slate-500">Your profile has no bio yet.</span>
              ) : resume.summary.trim() ? (
                <span className="block text-xs text-slate-500">Skipped because your summary is not empty.</span>
              ) : null}
            </Check>
            <Check checked={choices.education} onChange={set('education')} disabled={!(data.education || []).length}>
              <span className="font-medium">Education</span>
              {(data.education || []).length ? (
                <span className="block text-xs text-slate-500">
                  {[data.education[0].degree, data.education[0].institution].filter(Boolean).join(', ')}
                </span>
              ) : null}
            </Check>
            <Check checked={choices.skills} onChange={set('skills')} disabled={!(data.skills || []).length}>
              <span className="font-medium">Skills</span>
              <span className="block text-xs text-slate-500">{(data.skills || []).length} on your profile</span>
            </Check>
          </div>

          {(data.projects || []).length ? (
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Your projects</h3>
              <div className="mt-2 space-y-2">
                {data.projects.map((proj) => (
                  <Check key={proj.id} checked={projectIds.includes(proj.id)} onChange={toggleProject(proj.id)}>
                    <span className="font-medium">{proj.name}</span>
                    <span className="block text-xs text-slate-500 truncate">
                      {[proj.tech_stack, proj.status].filter(Boolean).join(' | ')}
                    </span>
                  </Check>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
