import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, Download, FileSearch, FileText, Loader2, UserRound } from 'lucide-react';
import { Alert, Button, Skeleton } from '@/components/common';
import { apiErrorMessage, resumeBuilderService } from '@/services/resumeBuilderService';
import { createAutosave, saveStatusLabel } from '@/utils/autosave';
import { LIMITS, TEMPLATES, normalizeResume, resumeHints, switchTemplate, toPayload } from '@/utils/resumeDocument';
import usePlatformSettings from '@/hooks/usePlatformSettings';
import { enabledFormats, formatDetail } from '@/utils/platformSettings';
import ResumePreview from './ResumePreview';
import ImportModal from './ImportModal';
import { ContactEditor, SectionEditor } from './SectionEditors';

function SaveStatus({ state, onRetry }) {
  if (state === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-red-600" role="status">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        {saveStatusLabel(state)}.
        <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
          Retry
        </button>
      </span>
    );
  }
  const label = saveStatusLabel(state);
  if (!label) return <span className="text-xs text-transparent">.</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500" role="status" aria-live="polite">
      {state === 'saving' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
      {state === 'saved' ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> : null}
      {label}
    </span>
  );
}

const PICKER_COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' };

function TemplatePicker({ value, onChange }) {
  const settings = usePlatformSettings();
  const formats = enabledFormats(settings);
  // Formats the admin turned off stay hidden, except the one this resume already uses.
  const shown = Object.keys(TEMPLATES).filter((id) => formats.includes(id) || id === value);
  return (
    <div role="radiogroup" aria-label="Template" className={`grid gap-2 ${PICKER_COLUMNS[shown.length] || 'grid-cols-3'}`}>
      {shown.map((id) => {
        const t = TEMPLATES[id];
        const { name, description } = formatDetail(id, settings);
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(id)}
            className={`min-w-0 rounded-lg border px-3 py-2 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary/40 ${
              active ? 'border-brand-primary bg-brand-veryLight' : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <span
              className={`block text-sm font-semibold ${active ? 'text-brand-primary' : 'text-slate-900'}`}
              style={{ fontFamily: t.serif ? '"Times New Roman", Times, serif' : undefined }}
            >
              {name}
            </span>
            <span className="mt-0.5 hidden text-xs leading-snug text-slate-500 sm:block">{description}</span>
          </button>
        );
      })}
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-2" aria-busy="true" aria-label="Loading resume">
      <div className="space-y-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-48" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
      <Skeleton className="hidden h-[600px] lg:block" />
    </div>
  );
}

export default function ResumeEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [resume, setResume] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saveState, setSaveState] = useState('idle');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('edit');
  const [importOpen, setImportOpen] = useState(false);
  const autosaveRef = useRef(null);

  useEffect(() => {
    const autosave = createAutosave({
      save: (value) => resumeBuilderService.update(id, toPayload(value)),
      onChange: ({ state }) => setSaveState(state),
    });
    autosaveRef.current = autosave;
    return () => {
      // Save what is left when leaving the editor inside the app.
      autosave.flush().catch(() => {});
      autosave.dispose();
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setResume(null);
    setLoadError('');
    resumeBuilderService
      .get(id)
      .then((data) => !cancelled && setResume(normalizeResume(data)))
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err?.response?.status === 404
            ? 'This resume does not exist or belongs to another account.'
            : apiErrorMessage(err, 'Could not load this resume.'),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    const warn = (e) => {
      if (autosaveRef.current?.hasUnsaved) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const change = useCallback((next) => {
    setResume(next);
    autosaveRef.current?.schedule(next);
  }, []);

  const flushOrWarn = async () => {
    const ok = await autosaveRef.current?.flush();
    if (ok === false) {
      setNotice({ variant: 'error', text: 'Your latest changes are not saved yet. Retry saving, then try again.' });
      return false;
    }
    return true;
  };

  const download = async (format) => {
    setBusy(format);
    setNotice(null);
    try {
      if (!(await flushOrWarn())) return;
      const name = await resumeBuilderService.download(id, format);
      setNotice({ variant: 'success', text: `Downloaded ${name}.` });
    } catch (err) {
      setNotice({ variant: 'error', text: apiErrorMessage(err, 'Download failed. Please try again.') });
    } finally {
      setBusy('');
    }
  };

  const checkWithAts = async () => {
    setBusy('ats');
    setNotice(null);
    try {
      if (!(await flushOrWarn())) return;
      navigate(`/ats-analyzer?resume_id=${encodeURIComponent(id)}`);
    } finally {
      setBusy('');
    }
  };

  const hints = useMemo(() => (resume ? resumeHints(resume) : []), [resume]);
  const isBlank = useMemo(
    () =>
      resume &&
      !resume.summary.trim() &&
      !resume.education.length &&
      !resume.experience.length &&
      !resume.projects.length &&
      !resume.skills.length,
    [resume],
  );

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <Alert variant="error" title="Could not open resume">
          {loadError}
        </Alert>
        <Link to="/resume-builder" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-primary">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to your resumes
        </Link>
      </div>
    );
  }

  if (!resume) return <EditorSkeleton />;

  return (
    <div className="pb-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <Link to="/resume-builder" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> All resumes
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <label htmlFor="resume-title" className="sr-only">
              Resume name
            </label>
            <input
              id="resume-title"
              value={resume.title}
              maxLength={LIMITS.title}
              onChange={(e) => change({ ...resume, title: e.target.value })}
              onBlur={() => !resume.title.trim() && change({ ...resume, title: 'Untitled resume' })}
              className="min-w-0 max-w-full flex-1 rounded-md border border-transparent bg-transparent px-1 -mx-1 text-xl font-display font-bold text-slate-900 hover:border-slate-200 focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20 sm:text-2xl"
            />
            <SaveStatus state={saveState} onRetry={() => autosaveRef.current?.retry()} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" leftIcon={UserRound} disabled={Boolean(busy)} onClick={async () => {
            if (await flushOrWarn()) navigate(`/placement-profile?resumeId=${resume.id}`);
          }}>Use in Placement Profile</Button>
          <Button variant="outline" size="sm" leftIcon={UserRound} onClick={() => setImportOpen(true)}>
            Import
          </Button>
          <Button variant="outline" size="sm" leftIcon={Download} isLoading={busy === 'pdf'} disabled={Boolean(busy)} onClick={() => download('pdf')}>
            PDF
          </Button>
          <Button variant="outline" size="sm" leftIcon={FileText} isLoading={busy === 'docx'} disabled={Boolean(busy)} onClick={() => download('docx')}>
            Word
          </Button>
          <Button size="sm" leftIcon={FileSearch} isLoading={busy === 'ats'} disabled={Boolean(busy)} onClick={checkWithAts}>
            Check with ATS
          </Button>
        </div>
      </div>

      {notice ? (
        <Alert variant={notice.variant} className="mt-4" onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      ) : null}

      <div className="mt-4 grid grid-cols-2 rounded-lg border border-slate-200 bg-white p-1 lg:hidden" role="tablist">
        {['edit', 'preview'].map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-md py-1.5 text-sm font-medium ${tab === key ? 'bg-brand-primary text-white' : 'text-slate-600'}`}
          >
            {key === 'edit' ? 'Edit' : 'Preview'}
          </button>
        ))}
      </div>

      {/* On desktop each column scrolls on its own so the preview stays in view. */}
      <div className="mt-4 grid grid-cols-1 gap-6 lg:h-[calc(100dvh-12rem)] lg:min-h-[520px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={`space-y-4 ${tab === 'edit' ? '' : 'hidden'} lg:block lg:overflow-y-auto lg:pr-2 lg:pb-6`}>
          {isBlank ? (
            <div className="flex flex-col gap-3 rounded-card border border-brand-border bg-brand-veryLight p-4 sm:flex-row sm:items-center">
              <p className="flex-1 text-sm text-slate-700">
                Save time by pulling in your profile, education, skills and projects.
              </p>
              <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
                Import from profile
              </Button>
            </div>
          ) : null}

          <section className="rounded-card border border-slate-200 bg-white p-4 sm:p-5" aria-labelledby="template-h">
            <h2 id="template-h" className="text-base font-semibold text-slate-900">Template</h2>
            <p className="mt-0.5 text-xs text-brand-muted">
              All three are single column with plain text, so applicant tracking systems can read them.
            </p>
            <div className="mt-3">
              <TemplatePicker value={resume.template_id} onChange={(template_id) => change(switchTemplate(resume, template_id))} />
            </div>
          </section>

          <ContactEditor resume={resume} onChange={change} />

          {resume.section_order.map((key, i) => (
            <SectionEditor
              key={key}
              sectionKey={key}
              index={i}
              count={resume.section_order.length}
              resume={resume}
              onChange={change}
            />
          ))}
        </div>

        <aside className={`${tab === 'preview' ? '' : 'hidden'} lg:block lg:overflow-y-auto lg:pb-6`} aria-label="Resume preview">
          <div>
            <div className="rounded-card border border-slate-200 bg-slate-100 p-3 sm:p-4">
              <ResumePreview resume={resume} />
            </div>
            {hints.length ? (
              <div className="mt-3 rounded-card border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-semibold text-slate-900">Before you send it</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                  {hints.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </aside>
      </div>

      <ImportModal isOpen={importOpen} onClose={() => setImportOpen(false)} resume={resume} onApply={change} />
    </div>
  );
}
