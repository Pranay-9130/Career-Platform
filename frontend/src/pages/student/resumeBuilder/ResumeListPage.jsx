import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { Alert, Button, Input, Modal, Skeleton } from '@/components/common';
import { apiErrorMessage, resumeBuilderService } from '@/services/resumeBuilderService';
import { DEFAULT_TEMPLATE, LIMITS, TEMPLATES, resolveTemplate, templateSectionOrder } from '@/utils/resumeDocument';
import usePlatformSettings from '@/hooks/usePlatformSettings';
import { enabledFormats, formatDetail, pickFormat } from '@/utils/platformSettings';

function formatDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function ScoreText({ score }) {
  if (score === null || score === undefined) return <span className="text-slate-500">Not checked</span>;
  const color = score >= 75 ? 'text-emerald-700' : score >= 50 ? 'text-amber-700' : 'text-red-700';
  return <span className={`font-semibold ${color}`}>ATS {score}/100</span>;
}

function ResumeCard({ item, settings, onRename, onDuplicate, onDelete, disabled }) {
  const formatName = formatDetail(resolveTemplate(item.template_id), settings).name;
  return (
    <li className="flex flex-col rounded-card border border-slate-200 bg-white transition-shadow hover:shadow-card-hover">
      <Link to={`/resume-builder/${item.id}`} className="block flex-1 p-4 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 rounded-t-card">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-veryLight text-brand-primary">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold text-slate-900">{item.title}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {formatName} template
              {item.is_primary ? ' | Default for ATS checks' : ''}
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between text-xs">
          <span className="text-slate-500">Edited {formatDate(item.updated_at)}</span>
          <ScoreText score={item.latest_ats_score} />
        </div>
      </Link>
      <div className="flex border-t border-slate-100 px-2 py-1.5">
        <Button variant="ghost" size="sm" leftIcon={Pencil} onClick={() => onRename(item)} disabled={disabled}>
          Rename
        </Button>
        <Button variant="ghost" size="sm" leftIcon={Copy} onClick={() => onDuplicate(item)} disabled={disabled}>
          Duplicate
        </Button>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={Trash2}
          onClick={() => onDelete(item)}
          disabled={disabled}
          className="ml-auto hover:!bg-red-50 hover:!text-red-700"
        >
          Delete
        </Button>
      </div>
    </li>
  );
}

export default function ResumeListPage() {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [format, setFormat] = useState(DEFAULT_TEMPLATE);
  const settings = usePlatformSettings();
  const formats = enabledFormats(settings);

  const load = async () => {
    setError('');
    try {
      setList(await resumeBuilderService.list());
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load your resumes.'));
      setList((l) => l || { items: [], total: 0, limit: 20 });
    }
  };

  useEffect(() => {
    load();
  }, []);

  const run = async (fn, fallback) => {
    setBusy(true);
    setError('');
    try {
      return await fn();
    } catch (err) {
      setError(apiErrorMessage(err, fallback));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const startCreate = () => {
    setFormat(pickFormat(DEFAULT_TEMPLATE, formats));
    setChoosing(true);
  };

  const create = async () => {
    const created = await run(
      () => resumeBuilderService.create({ template_id: format, section_order: templateSectionOrder(format) }),
      'Could not create a resume.',
    );
    if (created) navigate(`/resume-builder/${created.id}`);
  };

  const duplicate = async (item) => {
    const copy = await run(() => resumeBuilderService.duplicate(item.id), 'Could not duplicate the resume.');
    if (copy) await load();
  };

  const saveRename = async (e) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title || !renaming) return;
    const ok = await run(() => resumeBuilderService.update(renaming.id, { title }), 'Could not rename the resume.');
    if (ok) {
      setRenaming(null);
      await load();
    }
  };

  const confirmDelete = async () => {
    const target = deleting;
    const ok = await run(async () => {
      await resumeBuilderService.remove(target.id);
      return true;
    }, 'Could not delete the resume.');
    if (ok) {
      setDeleting(null);
      await load();
    }
  };

  const items = list?.items || [];
  const limit = list?.limit || 20;
  const atLimit = items.length >= limit;

  return (
    <div className="pb-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900">Resume builder</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-600">
            Write your resume once, keep versions for different roles, and download it as PDF or Word.
          </p>
        </div>
        {items.length ? (
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">
              {items.length} of {limit}
            </span>
            <Button leftIcon={Plus} onClick={startCreate} isLoading={busy && !renaming && !deleting && !choosing} disabled={busy || atLimit}>
              New resume
            </Button>
          </div>
        ) : null}
      </div>

      {error ? (
        <Alert variant="error" className="mt-4" onClose={() => setError('')}>
          {error}
        </Alert>
      ) : null}
      {atLimit ? (
        <Alert variant="info" className="mt-4">
          You have {limit} resumes, the most you can keep. Delete one to add another.
        </Alert>
      ) : null}

      {list === null ? (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading resumes">
          {[0, 1, 2].map((k) => (
            <li key={k}>
              <Skeleton className="h-40" rounded="rounded-card" />
            </li>
          ))}
        </ul>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-card border border-slate-200 bg-white p-8 text-center sm:p-12">
          <FileText className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">No resumes yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Start one now. You can import your profile and projects, then pick a layout.
          </p>
          <Button className="mt-4" leftIcon={Plus} onClick={startCreate}>
            Create your first resume
          </Button>
        </div>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <ResumeCard
              key={item.id}
              item={item}
              settings={settings}
              disabled={busy}
              onRename={(r) => {
                setNewTitle(r.title);
                setRenaming(r);
              }}
              onDuplicate={duplicate}
              onDelete={setDeleting}
            />
          ))}
        </ul>
      )}

      <Modal
        isOpen={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        size="sm"
        title="Rename resume"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button type="submit" form="rename-form" isLoading={busy} disabled={!newTitle.trim()}>
              Save
            </Button>
          </>
        }
      >
        <form id="rename-form" onSubmit={saveRename}>
          <Input
            id="rename-title"
            label="Name"
            value={newTitle}
            maxLength={LIMITS.title}
            autoFocus
            onChange={(e) => setNewTitle(e.target.value)}
            helperText="Only you see this name. Try the role or company it is for."
          />
        </form>
      </Modal>

      <Modal
        isOpen={choosing}
        onClose={() => setChoosing(false)}
        size="md"
        title="Choose a format"
        description="All three read well in applicant tracking systems. You can switch later without losing anything."
        footer={
          <>
            <Button variant="ghost" onClick={() => setChoosing(false)}>
              Cancel
            </Button>
            <Button onClick={create} isLoading={busy}>
              Start writing
            </Button>
          </>
        }
      >
        <div role="radiogroup" aria-label="Resume format" className="grid gap-2">
          {Object.keys(TEMPLATES).filter((id) => formats.includes(id)).map((id) => {
            const active = format === id;
            const t = formatDetail(id, settings);
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setFormat(id)}
                className={`rounded-lg border px-4 py-3 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary/40 ${
                  active ? 'border-brand-primary bg-brand-veryLight' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className={`block text-sm font-semibold ${active ? 'text-brand-primary' : 'text-slate-900'}`}>
                  {t.name}
                </span>
                <span className="mt-0.5 block text-xs text-slate-600">{t.description}</span>
              </button>
            );
          })}
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        size="sm"
        title="Delete resume?"
        description={deleting ? `"${deleting.title}" will be removed for good. This cannot be undone.` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} isLoading={busy}>
              Delete
            </Button>
          </>
        }
      >
        {deleting?.is_primary && items.length > 1 ? (
          <p className="text-sm text-slate-600">Your most recently edited resume becomes the default for ATS checks.</p>
        ) : (
          <p className="text-sm text-slate-600">Downloaded copies on your device are not affected.</p>
        )}
      </Modal>
    </div>
  );
}
