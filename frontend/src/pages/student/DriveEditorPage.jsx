import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import {
  CGPA_SCALES,
  EMPTY_CRITERIA,
  JOB_TYPES,
  SCORE_SCALES,
  criteriaForm,
  criteriaPayload,
  drivePayload,
  toLocalInput,
} from '@/utils/campus';

const panel = 'rounded-xl border border-brand-border bg-white p-5 sm:p-6';
const EMPTY_DETAILS = { title: '', company_name: '', job_type: 'Full-time', location: '', compensation: '', description: '', deadline: '' };

function ScoreRule({ label, field, scale, scales, form, set }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-end gap-2">
      <Input label={label} name={field} inputMode="decimal" value={form[field]} onChange={set(field)} placeholder="No rule" />
      <Select aria-label={`${label} scale`} value={form[scale]} onChange={set(scale)}>
        {scales.map((s) => <option key={s.value || s} value={s.value || s}>{s.label || `out of ${s}`}</option>)}
      </Select>
    </div>
  );
}

export default function DriveEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [criteria, setCriteria] = useState(EMPTY_CRITERIA);
  const [drive, setDrive] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [colleges, setColleges] = useState([]);
  const [collegeId, setCollegeId] = useState('');

  // New drive: staff of one college use it; admins and staff of several colleges choose.
  useEffect(() => {
    if (id) return;
    campusService.overview().then((o) => {
      setColleges(o.colleges);
      setCollegeId(o.colleges[0]?.id || '');
    }).catch((err) => setError(apiError(err, 'Could not load your colleges.')));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    campusService.drive(id).then((d) => {
      setDrive(d);
      setDetails({
        title: d.title, company_name: d.company_name, job_type: d.job_type, location: d.location || '',
        compensation: d.compensation || '', description: d.description || '', deadline: toLocalInput(d.deadline),
      });
      setCriteria(criteriaForm(d.criteria));
    }).catch((err) => setError(apiError(err, 'Could not load the drive.')));
  }, [id]);

  const rules = useMemo(() => criteriaPayload(criteria), [criteria]);

  // Live count of matching students while the rules change.
  useEffect(() => {
    const institutionId = id ? drive?.institution_id : collegeId;
    if (!institutionId) return undefined;
    const handle = setTimeout(() => {
      campusService.preview(rules, institutionId)
        .then((p) => setPreview({ ...p, error: '' }))
        .catch((err) => setPreview((p) => ({ ...(p || {}), error: apiError(err, 'Check the rules.') })));
    }, 400);
    return () => clearTimeout(handle);
  }, [rules, id, drive, collegeId]);

  const setD = (field) => (event) => setDetails((d) => ({ ...d, [field]: event.target.value }));
  const setC = (field) => (event) => setCriteria((c) => ({ ...c, [field]: event.target.value }));

  const save = async (event) => {
    event.preventDefault();
    if (!details.title.trim() || !details.company_name.trim()) {
      setError('Add the role title and the company name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = drivePayload(details, criteria);
      const saved = id
        ? await campusService.updateDrive(id, body)
        : await campusService.createDrive({ ...body, institution_id: collegeId || null });
      navigate(`/placement-cell/drives/${saved.id}`);
    } catch (err) {
      setError(apiError(err, 'Could not save the drive.'));
      setSaving(false);
    }
  };

  const counts = preview?.counts;
  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div>
        <Link to={id ? `/placement-cell/drives/${id}` : '/placement-cell?tab=drives'} className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
        </Link>
        <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">{id ? 'Edit drive' : 'New campus drive'}</h1>
        {drive?.status === 'published' && (
          <p className="mt-1 text-sm text-amber-800">This drive is open. Changing the rules screens every student again and flags anyone who showed interest but no longer matches.</p>
        )}
      </div>

      {error && <Alert variant="error" onClose={() => setError('')}>{error}</Alert>}

      <form onSubmit={save} noValidate className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <section className={panel} aria-labelledby="details-heading">
            <h2 id="details-heading" className="mb-4 text-base font-semibold text-slate-900">Role</h2>
            {!id && colleges.length > 1 && (
              <div className="mb-4">
                <Select label="College" value={collegeId} onChange={(e) => setCollegeId(e.target.value)}>
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Role title" name="title" value={details.title} onChange={setD('title')} maxLength={200} required />
              <Input label="Company" name="company_name" value={details.company_name} onChange={setD('company_name')} maxLength={200} required />
              <Select label="Type" name="job_type" value={details.job_type} onChange={setD('job_type')}>
                {JOB_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
              <Input label="Location" name="location" value={details.location} onChange={setD('location')} maxLength={150} />
              <Input label="Pay or CTC" name="compensation" value={details.compensation} onChange={setD('compensation')} maxLength={100} placeholder="For example 6 LPA" />
              <Input label="Interest closes" name="deadline" type="datetime-local" value={details.deadline} onChange={setD('deadline')} />
            </div>
            <div className="mt-4">
              <Textarea label="Description" name="description" rows={4} maxLength={5000} value={details.description} onChange={setD('description')} />
            </div>
          </section>

          <section className={panel} aria-labelledby="rules-heading">
            <h2 id="rules-heading" className="text-base font-semibold text-slate-900">Who can apply</h2>
            <p className="mt-1 mb-4 text-sm text-slate-600">Leave a box empty for no rule. Use commas between values. Scores are compared only on the same scale.</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label="Batches" name="batches" value={criteria.batches} onChange={setC('batches')} placeholder="2027" />
              <Input label="Degrees" name="degrees" value={criteria.degrees} onChange={setC('degrees')} placeholder="B.Tech, MCA" />
              <Input label="Branches" name="branches" value={criteria.branches} onChange={setC('branches')} placeholder="CSE, IT" />
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <ScoreRule label="Minimum CGPA" field="min_cgpa" scale="cgpa_scale" scales={CGPA_SCALES} form={criteria} set={setC} />
              <ScoreRule label="Minimum 10th" field="min_tenth" scale="tenth_scale" scales={SCORE_SCALES} form={criteria} set={setC} />
              <ScoreRule label="Minimum 12th" field="min_twelfth" scale="twelfth_scale" scales={SCORE_SCALES} form={criteria} set={setC} />
              <ScoreRule label="Minimum diploma" field="min_diploma" scale="diploma_scale" scales={SCORE_SCALES} form={criteria} set={setC} />
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <Input label="Active backlogs allowed" name="max_active_backlogs" inputMode="numeric" value={criteria.max_active_backlogs} onChange={setC('max_active_backlogs')} placeholder="No rule" />
              <Input label="Backlogs ever allowed" name="max_historical_backlogs" inputMode="numeric" value={criteria.max_historical_backlogs} onChange={setC('max_historical_backlogs')} placeholder="No rule" />
              <Input label="Gap allowed (months)" name="max_gap_months" inputMode="numeric" value={criteria.max_gap_months} onChange={setC('max_gap_months')} placeholder="No rule" />
            </div>
          </section>
        </div>

        <aside className="xl:sticky xl:top-20 h-fit space-y-4">
          <section className={panel} aria-labelledby="preview-heading" aria-live="polite">
            <h2 id="preview-heading" className="text-base font-semibold text-slate-900">Students who match now</h2>
            {preview?.error && <p className="mt-2 text-sm text-red-700">{preview.error}</p>}
            {counts ? (
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-slate-600">Eligible</dt><dd className="font-semibold text-emerald-700">{counts.eligible}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-600">Needs review</dt><dd className="font-semibold text-amber-700">{counts.needs_review}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-600">Not eligible</dt><dd className="font-semibold text-slate-900">{counts.ineligible}</dd></div>
                <div className="flex justify-between border-t border-slate-100 pt-2"><dt className="text-slate-600">Linked students</dt><dd>{preview.total}</dd></div>
              </dl>
            ) : !preview?.error && <p className="mt-2 text-sm text-slate-500">Counting...</p>}
            <p className="mt-3 text-xs text-slate-500">Needs review means a value is missing, not verified, or on a different scale.</p>
          </section>
          <Button type="submit" className="w-full" isLoading={saving}>{id ? 'Save changes' : 'Save as draft'}</Button>
        </aside>
      </form>
    </div>
  );
}
