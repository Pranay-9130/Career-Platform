import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Upload, Sparkles, CheckCircle2, ArrowRight } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { placementProfileService } from '@/services/placementProfileService';
import { resumeBuilderService } from '@/services/resumeBuilderService';
import { apiError } from '@/utils/institutions';
import { CGPA_SCALES } from '@/utils/placementProfile';

const labels = {
  full_name: 'Full name', phone: 'Phone number', current_city: 'Current city', degree: 'Degree', branch: 'Branch',
  graduation_year: 'Graduation year', cgpa: 'CGPA', cgpa_scale: 'CGPA scale', skills: 'Technical skills',
  has_experience: 'Experience', github_url: 'GitHub', linkedin_url: 'LinkedIn', portfolio_url: 'Portfolio',
};
export const resumeDetailLabels = { education: 'Education from resume', projects: 'Projects', internships: 'Internships', experience: 'Work experience', certifications: 'Certifications' };

export function ResumeDetailFields({ value = {}, onChange, onlyPresent = false }) {
  return Object.entries(resumeDetailLabels).filter(([key]) => !onlyPresent || key in value).map(([key, label]) => (
    <Textarea key={key} label={label} rows={3} value={(value[key] || []).join('\n')}
      onChange={(event) => onChange({ ...value, [key]: event.target.value.split('\n') })}
      helperText="One entry per line" maxLength={10020} />
  ));
}

export default function ResumeProfileImport({ data, initialResumeId, onImported, disabled }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [review, setReview] = useState({});
  const [resumes, setResumes] = useState(null);
  const [resumeId, setResumeId] = useState('');
  const [success, setSuccess] = useState('');
  const [expanded, setExpanded] = useState(Boolean(initialResumeId));
  const requestedRef = useRef(false);

  const previewResume = async (call, kind) => {
    setExpanded(true); setBusy(kind); setError(''); setSuccess(''); setPreview(null);
    try {
      const result = await call();
      setPreview(result);
      setReview(result.values || {});
    } catch (err) {
      setError(apiError(err, 'Could not read your resume. Try another file or complete the profile manually.'));
    } finally { setBusy(''); }
  };

  useEffect(() => {
    if (initialResumeId && !requestedRef.current) {
      requestedRef.current = true;
      previewResume(() => placementProfileService.previewSaved(initialResumeId), 'saved');
    }
  }, [initialResumeId]);

  const chooseSaved = async () => {
    setExpanded(true); setBusy('list'); setError('');
    try {
      const result = await resumeBuilderService.list();
      const items = result.items || [];
      setResumes(items);
      setResumeId(items[0]?.id || '');
    } catch (err) { setError(apiError(err, 'Could not load your saved resumes.')); }
    finally { setBusy(''); }
  };

  const confirm = async () => {
    const values = Object.fromEntries(Object.entries(review).filter(([, value]) => value !== '' && value !== null));
    if (values.graduation_year !== undefined) values.graduation_year = Number(values.graduation_year);
    if (values.cgpa !== undefined) values.cgpa = Number(values.cgpa);
    if (values.cgpa !== undefined && !values.cgpa_scale && !data.values?.cgpa_scale) {
      setError('Choose the CGPA scale from your academic record, or remove the CGPA suggestion.');
      return;
    }
    if (values.skills) values.skills = Array.isArray(values.skills) ? values.skills : values.skills.split(',').map((item) => item.trim()).filter(Boolean);
    if (values.resume_details) values.resume_details = Object.fromEntries(Object.entries(values.resume_details).map(([key, items]) => [key, items.filter((item) => item.trim())]));
    setBusy('confirm'); setError('');
    try {
      const result = await placementProfileService.importResume(values, preview.preview_token);
      onImported(result);
      setPreview(null);
      setSuccess(result.imported_fields?.length ? 'Resume details saved. Review the remaining profile fields and submit for faculty verification.' : 'Your existing profile details are saved. There were no additional fields to add.');
    } catch (err) { setError(apiError(err, 'Could not save resume details. Check the highlighted information.')); }
    finally { setBusy(''); }
  };

  const missing = data.essential?.missing || [];
  const remaining = preview ? missing.filter(({ field }) => {
    if (field === 'cgpa') return !(review.cgpa !== undefined && review.cgpa !== '' && (review.cgpa_scale || data.values.cgpa_scale));
    return review[field] === undefined || review[field] === '' || review[field] === null;
  }) : missing;
  const advancedMissing = (data.progress?.missing || []).filter(({ field }) => !missing.some((item) => item.field === field));
  const set = (field, value) => setReview((current) => ({ ...current, [field]: value }));
  const fields = Object.keys(review).filter((field) => field !== 'resume_details');
  return (
    <section className="overflow-hidden rounded-xl border border-brand-border bg-white" aria-labelledby="resume-import-title">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 bg-brand-veryLight">
        <div className="flex min-w-0 gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-brand-primary"><Sparkles className="h-5 w-5" aria-hidden="true" /></div>
          <div><h2 id="resume-import-title" className="font-semibold text-slate-900">Complete your profile with a resume</h2>
            <p className="mt-1 text-sm text-slate-600">Import your details, review the suggestions and fill any gaps.</p></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" aria-label="Upload resume" onChange={(event) => {
            const file = event.target.files?.[0]; event.target.value = '';
            if (file) previewResume(() => placementProfileService.previewUpload(file), 'upload');
          }} />
          <Button type="button" leftIcon={Upload} disabled={disabled || Boolean(busy)} isLoading={busy === 'upload'} onClick={() => fileRef.current?.click()}>Upload resume</Button>
          <Button type="button" variant="outline" leftIcon={FileText} disabled={disabled || Boolean(busy)} isLoading={busy === 'list'} onClick={chooseSaved}>Use saved resume</Button>
        </div>
      </div>
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Link className="font-medium text-brand-primary hover:underline" to="/resume-builder">Don&apos;t have a resume? Build your resume with AspirePath <ArrowRight className="inline h-4 w-4" /></Link>
          <a className="text-slate-600 hover:underline" href="#placement-form">Complete manually</a>
        </div>
        <p className="text-xs text-slate-500">PDF or DOCX, up to 5 MB. Your file is read for extraction only. Your confirmed skills and professional links also update your career profile.</p>
        {remaining.length > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><strong>Essential details still needed:</strong> {remaining.map((item) => item.label).join(', ')}.</p>}
        {advancedMissing.length > 0 && <details className="text-xs text-slate-600"><summary className="cursor-pointer font-medium">Remaining advanced profile details ({advancedMissing.length})</summary><p className="mt-2">{advancedMissing.map((item) => item.label).join(', ')}.</p></details>}
        {error && <Alert variant="error" onClose={() => setError('')}>{error}</Alert>}
        {success && <Alert variant="success" onClose={() => setSuccess('')}>{success}</Alert>}
        {busy === 'saved' && <p role="status" className="text-sm text-slate-600">Reading your saved resume…</p>}
        {expanded && resumes && (resumes.length ? <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Select label="Choose an AspirePath resume" value={resumeId} onChange={(event) => setResumeId(event.target.value)}>
            {resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.title}</option>)}
          </Select>
          <Button type="button" disabled={!resumeId || Boolean(busy)} variant="outline" onClick={() => previewResume(() => placementProfileService.previewSaved(resumeId), 'saved')}>Extract details</Button>
        </div> : <p className="text-sm text-slate-600">No saved resumes yet. <Link to="/resume-builder" className="text-brand-primary underline">Build a resume</Link>.</p>)}
        {preview && <section aria-labelledby="resume-review-heading" className="space-y-4 border-t border-slate-200 pt-4">
          <div><h3 id="resume-review-heading" className="font-semibold text-slate-900">Review suggested details</h3><p className="mt-1 text-sm text-slate-600">Edit or remove any suggestion before saving. Missing information will remain blank.</p></div>
          {preview.retained?.length > 0 && <p className="flex items-start gap-2 text-sm text-emerald-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> Existing profile or verified details retained.</p>}
          {!Object.keys(review).length ? <><p className="text-sm text-slate-600">No new details could be identified. You can continue manually below.</p>{preview.preview_token && <Button type="button" disabled={Boolean(busy)} isLoading={busy === 'confirm'} onClick={confirm}>Confirm existing details</Button>}</> : <>
            <div className="grid gap-4 sm:grid-cols-2">
              {fields.map((field) => field === 'cgpa_scale' ? <Select key={field} label={labels[field]} value={review[field] ?? ''} onChange={(event) => set(field, event.target.value)}>
                <option value="">Choose scale</option>{CGPA_SCALES.map((scale) => <option key={scale.value} value={scale.value}>{scale.label}</option>)}
              </Select> : field === 'has_experience' ? <Select key={field} label={labels[field]} value={String(review[field])} onChange={(event) => set(field, event.target.value === 'true')}><option value="true">Yes</option><option value="false">No</option></Select> :
                <Input key={field} label={labels[field] || field} value={Array.isArray(review[field]) ? review[field].join(', ') : review[field] ?? ''} onChange={(event) => set(field, event.target.value)} />)}
            </div>
            {review.resume_details && <ResumeDetailFields value={review.resume_details} onlyPresent onChange={(value) => set('resume_details', value)} />}
            <div className="flex flex-wrap gap-2"><Button type="button" disabled={Boolean(busy)} isLoading={busy === 'confirm'} onClick={confirm}>Confirm and add to profile</Button><Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => setPreview(null)}>Discard suggestions</Button></div>
          </>}
        </section>}
      </div>
    </section>
  );
}
