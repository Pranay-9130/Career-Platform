import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Eye, EyeOff, Plus, RefreshCw, RotateCcw, Search, Trash2, X } from 'lucide-react';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Textarea from '@/components/common/Textarea';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import { useConfirmDialog } from '@/components/common/ConfirmDialog';
import { careerRolesService } from '@/services/careerRolesService';
import {
  DEFAULT_OPTIONS,
  DISCARD_QUESTION,
  ROLE_VIEWS,
  STAGE_OPTIONS,
  apiErrorText,
  deleteBlockedReason,
  deleteQuestion,
  emptyResource,
  emptyRoleForm,
  emptySkill,
  filterRoles,
  formToPayload,
  hideQuestion,
  moveItem,
  resetQuestion,
  roleToForm,
  skillsWithErrors,
  studentsLabel,
  validateRoleForm,
  viewCounts,
} from '@/utils/careerRoles';

const fieldClass =
  'w-full rounded-lg border border-brand-border bg-white px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/30';

function FieldError({ text }) {
  return text ? <p className="mt-1 text-xs text-red-600">{text}</p> : null;
}

function SkillEditor({ skill, index, total, errors, options, open, onToggle, onChange, onMove, onRemove }) {
  const uid = useId();
  const at = (field) => errors[`skills.${index}.${field}`];
  const set = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    onChange({ ...skill, [field]: value });
  };
  const setResource = (j, field) => (event) => {
    const resources = skill.resources.map((r, k) => (k === j ? { ...r, [field]: event.target.value } : r));
    onChange({ ...skill, resources });
  };
  const hasError = Object.keys(errors).some((key) => key.startsWith(`skills.${index}.`));

  return (
    <div className={`rounded-xl border ${hasError ? 'border-red-300' : 'border-brand-border'} bg-white`}>
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex flex-1 items-center gap-2 text-left text-sm font-semibold text-brand-text"
        >
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          <span>{skill.name || `Skill ${index + 1}`}</span>
          <span className="text-xs font-normal text-brand-muted">Stage {skill.learning_stage}</span>
        </button>
        <button type="button" aria-label="Move skill up" title="Move up" disabled={index === 0}
          onClick={() => onMove(-1)} className="rounded p-1 text-brand-muted hover:bg-slate-100 disabled:opacity-30">
          <ArrowUp className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Move skill down" title="Move down" disabled={index === total - 1}
          onClick={() => onMove(1)} className="rounded p-1 text-brand-muted hover:bg-slate-100 disabled:opacity-30">
          <ArrowDown className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Remove skill" title="Remove skill" onClick={onRemove}
          className="rounded p-1 text-red-500 hover:bg-red-50">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {open && (
        <div className="grid gap-3 border-t border-brand-border px-3 py-3 sm:grid-cols-2">
          <Input label="Skill name" value={skill.name} onChange={set('name')} error={at('name')} />
          <div>
            <label htmlFor={`${uid}-category`} className="mb-1.5 block text-xs font-semibold text-brand-text">Category</label>
            <input id={`${uid}-category`} list="career-role-categories" className={fieldClass} value={skill.category} onChange={set('category')} />
            <FieldError text={at('category')} />
          </div>
          <div>
            <label htmlFor={`${uid}-stage`} className="mb-1.5 block text-xs font-semibold text-brand-text">Roadmap stage</label>
            <select id={`${uid}-stage`} className={fieldClass} value={skill.learning_stage}
              onChange={(e) => onChange({ ...skill, learning_stage: Number(e.target.value) })}>
              {STAGE_OPTIONS.map((stage) => <option key={stage.value} value={stage.value}>{stage.label}</option>)}
            </select>
          </div>
          <Input label="Time to learn" value={skill.estimated_duration} onChange={set('estimated_duration')}
            error={at('estimated_duration')} placeholder="2 weeks" />
          <label className="flex items-center gap-2 text-sm text-brand-text sm:col-span-2">
            <input type="checkbox" checked={skill.is_essential} onChange={set('is_essential')} />
            Essential for this role
          </label>
          <Textarea containerClassName="sm:col-span-2" label="Why it matters" rows={2}
            value={skill.why_it_matters} onChange={set('why_it_matters')} error={at('why_it_matters')} />
          <Textarea label="What students learn (one per line)" rows={3}
            value={skill.objectivesText} onChange={set('objectivesText')} error={at('objectives')} />
          <Textarea label="Practice task" rows={3}
            value={skill.practice_exercise} onChange={set('practice_exercise')} error={at('practice_exercise')} />
          <Input containerClassName="sm:col-span-2" label="Learn first (comma separated)"
            value={skill.prerequisitesText} onChange={set('prerequisitesText')} error={at('prerequisites')} />

          <div className="space-y-2 sm:col-span-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-brand-text">Learning links</span>
              <Button type="button" size="sm" variant="outline" leftIcon={Plus}
                disabled={skill.resources.length >= options.max_resources}
                onClick={() => onChange({ ...skill, resources: [...skill.resources, emptyResource()] })}>
                Add link
              </Button>
            </div>
            <FieldError text={at('resources')} />
            {skill.resources.map((resource, j) => (
              <div key={resource.key} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto_auto]">
                <div>
                  <input aria-label="Link name" placeholder="Name" className={fieldClass}
                    value={resource.title} onChange={setResource(j, 'title')} />
                  <FieldError text={errors[`skills.${index}.resources.${j}.title`]} />
                </div>
                <div>
                  <input aria-label="Link address" placeholder="https://" className={fieldClass}
                    value={resource.url} onChange={setResource(j, 'url')} />
                  <FieldError text={errors[`skills.${index}.resources.${j}.url`]} />
                </div>
                <select aria-label="Link type" className={fieldClass} value={resource.resource_type}
                  onChange={setResource(j, 'resource_type')}>
                  {options.resource_types.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <button type="button" aria-label="Remove link" title="Remove link"
                  onClick={() => onChange({ ...skill, resources: skill.resources.filter((_, k) => k !== j) })}
                  className="self-start rounded p-2 text-red-500 hover:bg-red-50">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminCareerRolesPage() {
  const [catalog, setCatalog] = useState({ revision: 0, roles: [], options: DEFAULT_OPTIONS });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState('all');
  const [selected, setSelected] = useState(null); // role title, or '' for a new role
  const [form, setForm] = useState(null);
  const [savedForm, setSavedForm] = useState(null);
  const [openSkills, setOpenSkills] = useState(new Set());
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const { confirm, confirmDialog } = useConfirmDialog();

  const options = catalog.options || DEFAULT_OPTIONS;
  const role = catalog.roles.find((r) => r.title === selected) || null;
  const isNew = selected === '';
  const dirty = form && JSON.stringify(form) !== JSON.stringify(savedForm);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setLoadError('');
    try {
      setCatalog(await careerRolesService.list(signal));
    } catch (err) {
      if (err?.name !== 'CanceledError') setLoadError(apiErrorText(err, 'Could not load the career roles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const visibleRoles = useMemo(() => filterRoles(catalog.roles, query, view), [catalog.roles, query, view]);
  const counts = useMemo(() => viewCounts(catalog.roles), [catalog.roles]);

  const openEditor = async (title) => {
    if (dirty && !(await confirm(DISCARD_QUESTION))) return;
    const next = title === '' ? emptyRoleForm() : roleToForm(catalog.roles.find((r) => r.title === title));
    setSelected(title);
    setForm(next);
    setSavedForm(next);
    setErrors({});
    setMessage(null);
    setOpenSkills(new Set(title === '' ? [0] : []));
  };

  const applyResult = (result, title, text) => {
    setCatalog(result);
    const fresh = result.roles.find((r) => r.title === title);
    if (fresh) {
      const next = roleToForm(fresh);
      setSelected(fresh.title);
      setForm(next);
      setSavedForm(next);
    } else {
      setSelected(null);
      setForm(null);
      setSavedForm(null);
    }
    setErrors({});
    setMessage({ variant: 'success', text });
  };

  const fail = (err, fallback) => {
    const stale = err?.response?.status === 409;
    setMessage({
      variant: 'error',
      text: stale ? 'Someone changed the roles since you opened this page. Refresh and try again.' : apiErrorText(err, fallback),
    });
  };

  const save = async () => {
    const existing = catalog.roles.map((r) => r.title);
    const found = validateRoleForm(form, { isNew, existingTitles: existing, options });
    setErrors(found);
    if (Object.keys(found).length) {
      setOpenSkills((prev) => new Set([...prev, ...skillsWithErrors(found)]));
      setMessage({ variant: 'error', text: 'Fix the fields marked in red.' });
      return;
    }
    setSaving(true);
    try {
      const payload = formToPayload(form, catalog.revision, { includeTitle: isNew });
      const result = isNew
        ? await careerRolesService.create(payload)
        : await careerRolesService.update(selected, payload);
      applyResult(result, isNew ? payload.title : selected, isNew ? 'Role added. Students can pick it now.' : 'Changes saved.');
    } catch (err) {
      fail(err, 'Could not save the role.');
    } finally {
      setSaving(false);
    }
  };

  const toggleHidden = async () => {
    if (!role.hidden && !(await confirm(hideQuestion(role)))) return;
    setSaving(true);
    try {
      const result = await careerRolesService.setHidden(role.title, !role.hidden, catalog.revision);
      applyResult(result, role.title, role.hidden ? 'Role shown to students again.' : 'Role hidden from students.');
    } catch (err) {
      fail(err, 'Could not change the role.');
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!(await confirm(resetQuestion(role)))) return;
    setSaving(true);
    try {
      applyResult(await careerRolesService.reset(role.title, catalog.revision), role.title, 'Role reset to the built-in version.');
    } catch (err) {
      fail(err, 'Could not reset the role.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!(await confirm(deleteQuestion(role)))) return;
    setSaving(true);
    try {
      applyResult(await careerRolesService.remove(role.title, catalog.revision), null, 'Role deleted.');
    } catch (err) {
      fail(err, 'Could not delete the role.');
    } finally {
      setSaving(false);
    }
  };

  const updateSkill = (i, skill) => setForm((f) => ({ ...f, skills: f.skills.map((s, k) => (k === i ? skill : s)) }));
  const toggleSkill = (i) => setOpenSkills((prev) => {
    const next = new Set(prev);
    if (next.has(i)) next.delete(i); else next.add(i);
    return next;
  });

  const blocked = role ? deleteBlockedReason(role) : '';

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      {confirmDialog}
      <datalist id="career-role-categories">
        {(options.categories || []).map((c) => <option key={c} value={c} />)}
      </datalist>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Career roles</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">
            The roles students pick in Skill Intelligence and Career Discovery, with their skills, roadmap stages and links.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onClick={() => load()} isLoading={loading}>Refresh</Button>
          <Button size="sm" leftIcon={Plus} onClick={() => openEditor('')}>Add role</Button>
        </div>
      </div>

      {loadError && <Alert variant="error">{loadError}</Alert>}

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <aside className="space-y-3">
          <Input aria-label="Search roles" placeholder="Search roles" leftIcon={Search}
            value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter roles">
            {ROLE_VIEWS.map((v) => (
              <button key={v.value} type="button" role="tab" aria-selected={view === v.value}
                onClick={() => setView(v.value)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${view === v.value
                  ? 'bg-brand-primary text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                {v.label} ({counts[v.value]})
              </button>
            ))}
          </div>
          <ul className="divide-y divide-brand-border overflow-hidden rounded-xl border border-brand-border bg-white">
            {loading && !catalog.roles.length && <li className="p-4 text-sm text-brand-muted">Loading roles...</li>}
            {!loading && !visibleRoles.length && <li className="p-4 text-sm text-brand-muted">No roles match.</li>}
            {visibleRoles.map((r) => (
              <li key={r.title}>
                <button type="button" onClick={() => openEditor(r.title)}
                  className={`w-full px-4 py-3 text-left hover:bg-slate-50 ${selected === r.title ? 'bg-blue-50' : ''}`}>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-brand-text">{r.title}</span>
                    {r.hidden && <Badge size="sm" variant="neutral">Hidden</Badge>}
                    {r.source === 'custom' && <Badge size="sm" variant="primary">Added</Badge>}
                    {r.edited && <Badge size="sm" variant="cyan">Edited</Badge>}
                  </div>
                  <div className="mt-0.5 text-xs text-brand-muted">
                    {r.domain} · {r.skills.length} skills · {studentsLabel(r.students)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="min-w-0">
          {!form ? (
            <div className="rounded-xl border border-dashed border-brand-border bg-white p-10 text-center text-sm text-brand-muted">
              Pick a role to edit it, or add a new one.
            </div>
          ) : (
            <div className="space-y-4 rounded-xl border border-brand-border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-brand-text">{isNew ? 'New role' : selected}</h2>
                {role && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" leftIcon={role.hidden ? Eye : EyeOff} onClick={toggleHidden} disabled={saving}>
                      {role.hidden ? 'Show to students' : 'Hide'}
                    </Button>
                    {role.source === 'built_in' && role.edited && (
                      <Button size="sm" variant="outline" leftIcon={RotateCcw} onClick={reset} disabled={saving}>Reset</Button>
                    )}
                    <Button size="sm" variant="destructive" leftIcon={Trash2} onClick={remove}
                      disabled={saving || Boolean(blocked)} title={blocked || 'Delete role'}>
                      Delete
                    </Button>
                  </div>
                )}
              </div>
              {role && blocked && role.source === 'custom' && <p className="text-xs text-brand-muted">{blocked}</p>}
              {message && <Alert variant={message.variant} onClose={() => setMessage(null)}>{message.text}</Alert>}

              <div className="grid gap-3 sm:grid-cols-2">
                {isNew && (
                  <Input label="Title" value={form.title} error={errors.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Product Analyst" />
                )}
                <div>
                  <label htmlFor="career-role-domain" className="mb-1.5 block text-xs font-semibold text-brand-text">Domain</label>
                  <input id="career-role-domain" list="career-role-domains" className={fieldClass} value={form.domain}
                    onChange={(e) => setForm({ ...form, domain: e.target.value })} />
                  <datalist id="career-role-domains">
                    {(options.domains || []).map((d) => <option key={d} value={d} />)}
                  </datalist>
                  <FieldError text={errors.domain} />
                </div>
                <Textarea containerClassName="sm:col-span-2" label="Description" rows={2} value={form.description}
                  error={errors.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-brand-text">Skills ({form.skills.length})</h3>
                  <Button size="sm" variant="outline" leftIcon={Plus}
                    disabled={form.skills.length >= options.max_skills}
                    onClick={() => {
                      setForm({ ...form, skills: [...form.skills, emptySkill()] });
                      setOpenSkills((prev) => new Set([...prev, form.skills.length]));
                    }}>
                    Add skill
                  </Button>
                </div>
                <FieldError text={errors.skills} />
                {form.skills.map((skill, i) => (
                  <SkillEditor
                    key={skill.key}
                    skill={skill}
                    index={i}
                    total={form.skills.length}
                    errors={errors}
                    options={options}
                    open={openSkills.has(i)}
                    onToggle={() => toggleSkill(i)}
                    onChange={(next) => updateSkill(i, next)}
                    onMove={(delta) => {
                      setForm({ ...form, skills: moveItem(form.skills, i, delta) });
                      setOpenSkills(new Set());
                    }}
                    onRemove={() => {
                      setForm({ ...form, skills: form.skills.filter((_, k) => k !== i) });
                      setOpenSkills(new Set());
                    }}
                  />
                ))}
              </div>

              <div className="flex justify-end gap-2 border-t border-brand-border pt-4">
                <Button variant="ghost" onClick={() => { setForm(savedForm); setErrors({}); }} disabled={!dirty || saving}>
                  Undo changes
                </Button>
                <Button onClick={save} isLoading={saving} disabled={!isNew && !dirty}>
                  {isNew ? 'Add role' : 'Save changes'}
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
