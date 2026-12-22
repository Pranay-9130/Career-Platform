import React, { useEffect, useState } from 'react';
import { Button } from '@/components/common';
import api from '@/services/api';
import { clearPlatformSettingsCache } from '@/hooks/usePlatformSettings';
import {
  DEFAULT_SETTINGS,
  RESUME_FORMAT_IDS,
  SURVIVAL_TOOL_IDS,
  SURVIVAL_TOOL_LABELS as TOOL_LABELS,
  formatDetail,
  formatUsageText,
  gradingScales,
  parseCategoryLines,
  parseScaleList,
  projectCategories,
} from '@/utils/platformSettings';

function errorText(err) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg.replace(/^Value error, /, '');
  return 'Could not save settings.';
}

export default function AdminSettingsPage() {
  const [form, setForm] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [scaleText, setScaleText] = useState(gradingScales(DEFAULT_SETTINGS).join(', '));
  const [categoryText, setCategoryText] = useState(projectCategories(DEFAULT_SETTINGS).join('\n'));
  const [formatUsage, setFormatUsage] = useState(null);

  const applyLoaded = (data) => {
    setForm(data);
    setScaleText(gradingScales(data).join(', '));
    setCategoryText(projectCategories(data).join('\n'));
  };

  useEffect(() => {
    api.get('/admin/settings')
      .then((response) => applyLoaded(response.data))
      .catch(() => setError('Could not load settings.'))
      .finally(() => setLoading(false));
    // Usage is a nice to have; the form works without it.
    api.get('/admin/settings/resume-format-usage')
      .then((response) => setFormatUsage(response.data))
      .catch(() => setFormatUsage(null));
  }, []);

  const toggleTool = (id) => setForm((prev) => ({
    ...prev, survival_tools: { ...prev.survival_tools, [id]: !prev.survival_tools[id] },
  }));
  const toggleFormat = (id) => setForm((prev) => ({
    ...prev,
    resume_formats: prev.resume_formats.includes(id)
      ? prev.resume_formats.filter((f) => f !== id)
      : [...prev.resume_formats, id],
  }));
  const setFormatDetail = (id, key, value) => setForm((prev) => ({
    ...prev,
    resume_format_details: {
      ...prev.resume_format_details,
      // Raw text while typing; the server tidies spaces and fills a blank description.
      [id]: { ...(prev.resume_format_details?.[id] || formatDetail(id, prev)), [key]: value },
    },
  }));
  const setLimit = (key, value) => setForm((prev) => ({
    ...prev, upload_limits: { ...prev.upload_limits, [key]: value === '' ? '' : Number(value) },
  }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const response = await api.put('/admin/settings', {
        ...form,
        grading_scales: parseScaleList(scaleText),
        project_categories: parseCategoryLines(categoryText),
      });
      applyLoaded(response.data);
      clearPlatformSettingsCache();
      setNotice('Saved. Students see the change on their next page load.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const box = 'bg-white rounded-2xl border border-slate-200 p-5 space-y-3';

  return (
    <form onSubmit={save} className="max-w-3xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-[28px]">Settings</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">Turn tools on or off, set upload limits, grading scales and project categories.</p>
      </div>
      {loading ? <p className="text-sm text-slate-500">Loading settings...</p> : null}

      <fieldset className={box} disabled={loading}>
        <legend className="text-sm font-semibold text-slate-800 px-1">Product upgrade rollout</legend>
        {[
          ['adaptive_career_discovery', 'Adaptive Career Discovery assessment'],
          ['interactive_preparation', 'Interactive Placement Preparation'],
          ['ai_interview_feedback', 'Optional AI interview feedback'],
          ['isolated_coding_practice', 'Isolated coding practice (runner required)'],
          ['voice_interviews', 'Optional voice interview practice'],
          ['preparation_email_reminders', 'Opt-in weekly preparation emails'],
        ].map(([key, title]) => <label key={key} className="flex items-center gap-3 text-sm text-slate-700">
          <input type="checkbox" checked={Boolean(form[key])} onChange={(event) => setForm((prev) => ({ ...prev, [key]: event.target.checked }))} />{title}
        </label>)}
        <p className="text-xs text-slate-500">Enable pilot features after staging verification. Existing assessments and the Study Library remain available.</p>
      </fieldset>
      <fieldset className={box} disabled={loading}>
        <legend className="text-sm font-semibold text-slate-800 px-1">College survival kit tools</legend>
        {SURVIVAL_TOOL_IDS.map((id) => (
          <label key={id} className="flex items-center gap-3 text-sm text-slate-700">
            <input type="checkbox" checked={form.survival_tools[id] !== false} onChange={() => toggleTool(id)} />
            {TOOL_LABELS[id]}
          </label>
        ))}
      </fieldset>

      <fieldset className={box} disabled={loading}>
        <legend className="text-sm font-semibold text-slate-800 px-1">Resume builder formats</legend>
        <p className="text-xs text-slate-500">
          Turning a format off hides it for new resumes. Existing resumes keep working. Students see the name and
          description below when they pick a format; a blank description shows the built-in one.
        </p>
        {RESUME_FORMAT_IDS.map((id) => {
          const detail = form.resume_format_details?.[id] || formatDetail(id, form);
          return (
            <div key={id} className="rounded-xl border border-slate-100 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-3 text-sm font-medium text-slate-800">
                  <input type="checkbox" checked={form.resume_formats.includes(id)} onChange={() => toggleFormat(id)} />
                  {formatDetail(id, form).name}
                </label>
                {formatUsage?.[id] ? <span className="text-xs text-slate-500">{formatUsageText(formatUsage[id])}</span> : null}
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                <label className="text-xs text-slate-600 space-y-1">
                  <span className="block">Name</span>
                  <input type="text" required minLength={2} maxLength={40} value={detail.name}
                    onChange={(e) => setFormatDetail(id, 'name', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs text-slate-600 space-y-1 sm:col-span-2">
                  <span className="block">Description</span>
                  <input type="text" maxLength={200} value={detail.description}
                    onChange={(e) => setFormatDetail(id, 'description', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                </label>
              </div>
            </div>
          );
        })}
      </fieldset>

      <fieldset className={box} disabled={loading}>
        <legend className="text-sm font-semibold text-slate-800 px-1">Upload limits</legend>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="text-sm text-slate-700 space-y-1">
            <span className="block">Project ZIP (MB, up to 50)</span>
            <input type="number" min={1} max={50} required value={form.upload_limits.project_zip_mb}
              onChange={(e) => setLimit('project_zip_mb', e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-sm text-slate-700 space-y-1">
            <span className="block">Project image (MB, up to 5)</span>
            <input type="number" min={1} max={5} required value={form.upload_limits.project_image_mb}
              onChange={(e) => setLimit('project_image_mb', e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
        </div>
      </fieldset>

      <fieldset className={box} disabled={loading}>
        <legend className="text-sm font-semibold text-slate-800 px-1">SGPA and CGPA grading scales</legend>
        <label className="text-sm text-slate-700 space-y-1 block">
          <span className="block">Highest grade point of each scale, separated by commas. The first one is selected by default.</span>
          <input type="text" inputMode="decimal" required value={scaleText} placeholder="10, 4"
            onChange={(e) => setScaleText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        </label>
        <p className="text-xs text-slate-500">Up to 4 scales, each between 1 and 100.</p>
      </fieldset>

      <fieldset className={box} disabled={loading}>
        <legend className="text-sm font-semibold text-slate-800 px-1">Project categories</legend>
        <label className="text-sm text-slate-700 space-y-1 block">
          <span className="block">One category per line, in the order students see them.</span>
          <textarea rows={10} required value={categoryText}
            onChange={(e) => setCategoryText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono" />
        </label>
        <p className="text-xs text-slate-500">Up to 40 names, 2 to 60 characters each. Projects already filed under a removed category keep it.</p>
      </fieldset>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
      <div className="flex justify-end">
        <Button type="submit" isLoading={saving} disabled={loading}>Save settings</Button>
      </div>
    </form>
  );
}
