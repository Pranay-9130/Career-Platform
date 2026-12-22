import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Alert from '@/components/common/Alert';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import {
  CGPA_SCALES,
  DRIVE_WIZARD_STEPS,
  EMPTY_CRITERIA,
  JOB_TYPES,
  SCORE_SCALES,
  criteriaForm,
  criteriaPayload,
  drivePayload,
  toLocalInput,
  validateDrivePublish,
} from '@/utils/campus';

const panel = 'rounded-xl border border-brand-border bg-white p-5 sm:p-6';
const EMPTY_DETAILS = {
  title: '', company_name: '', job_type: 'Full-time', location: '', compensation: '', description: '', deadline: '',
  company_logo_url: '', company_website: '', recruiter_contact: '', employment_type: 'full_time',
  drive_type: 'on_campus', work_mode: 'onsite', vacancies: '', service_agreement: '', responsibilities: '',
  mandatory_skills: '', preferred_skills: '', notice_pdf_url: '', registration_open_at: '',
  withdrawal_deadline: '', registration_cap: '', rounds: [{ name: 'Online Assessment', kind: 'assessment', venue_or_link: '', instructions: '' }],
  registration_method: 'aspirepath', external_registration_url: '', required_documents: '', consent_text: '',
};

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
  const [step, setStep] = useState(1);
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [criteria, setCriteria] = useState(EMPTY_CRITERIA);
  const [drive, setDrive] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [colleges, setColleges] = useState([]);
  const [collegeId, setCollegeId] = useState('');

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
        ...EMPTY_DETAILS,
        title: d.title, company_name: d.company_name, job_type: d.job_type, location: d.location || '',
        compensation: d.compensation || '', description: d.description || '', deadline: toLocalInput(d.deadline),
        company_logo_url: d.company_logo_url || '', company_website: d.company_website || '',
        recruiter_contact: d.recruiter_contact || '', employment_type: d.employment_type || 'full_time',
        drive_type: d.drive_type || 'on_campus', work_mode: d.work_mode || 'onsite',
        vacancies: d.vacancies ? String(d.vacancies) : '', service_agreement: d.service_agreement || '',
        responsibilities: d.responsibilities || '',
        mandatory_skills: (d.mandatory_skills || []).join(', '), preferred_skills: (d.preferred_skills || []).join(', '),
        notice_pdf_url: d.notice_pdf_url || '', registration_open_at: toLocalInput(d.registration_open_at),
        withdrawal_deadline: toLocalInput(d.withdrawal_deadline),
        registration_cap: d.registration_cap ? String(d.registration_cap) : '',
        rounds: d.rounds?.length ? d.rounds : EMPTY_DETAILS.rounds,
        registration_method: d.registration_method || 'aspirepath',
        external_registration_url: d.external_registration_url || '',
        required_documents: (d.required_documents || []).join(', '), consent_text: d.consent_text || '',
      });
      setCriteria(criteriaForm(d.criteria));
    }).catch((err) => setError(apiError(err, 'Could not load the drive.')));
  }, [id]);

  const rules = useMemo(() => criteriaPayload(criteria), [criteria]);

  useEffect(() => {
    const institutionId = id ? drive?.institution_id : collegeId;
    if (!institutionId) return undefined;
    let current = true;
    const handle = setTimeout(() => {
      campusService.preview(rules, institutionId)
        .then((p) => current && setPreview({ ...p, error: '' }))
        .catch((err) => current && setPreview((p) => ({ ...(p || {}), error: apiError(err, 'Check the rules.') })));
    }, 400);
    return () => {
      current = false;
      clearTimeout(handle);
    };
  }, [rules, id, drive, collegeId]);

  const setD = (field) => (event) => setDetails((d) => ({ ...d, [field]: event.target.value }));
  const setC = (field) => (event) => setCriteria((c) => ({ ...c, [field]: event.target.value }));

  const saveDrive = async (publishAfter = false) => {
    if (!details.title.trim() || !details.company_name.trim()) {
      setError('Add the role title and the company name.');
      return;
    }
    if (publishAfter) {
      const errs = validateDrivePublish(details);
      if (errs.length) {
        setError(errs[0]);
        return;
      }
    }
    setSaving(true);
    setError('');
    try {
      const body = drivePayload(details, criteria);
      const saved = id
        ? await campusService.updateDrive(id, body)
        : await campusService.createDrive({ ...body, institution_id: collegeId || null });
      if (publishAfter && saved.status === 'draft') {
        await campusService.action(saved.id, 'publish');
      }
      navigate(`/placement/drives/${saved.id}`);
    } catch (err) {
      setError(apiError(err, 'Could not save the drive.'));
      setSaving(false);
    }
  };

  const counts = preview?.counts;
  const publishErrors = validateDrivePublish(details);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900">{id ? 'Edit campus drive' : 'New campus drive'}</h1>
        <p className="mt-1 text-sm text-slate-600">Drafts save incomplete. Complete all required details before publishing to students.</p>
      </div>

      <nav aria-label="Drive wizard steps" className="flex flex-wrap gap-1.5">
        {DRIVE_WIZARD_STEPS.map((item) => (
          <button key={item.step} type="button" onClick={() => setStep(item.step)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium ${step === item.step
              ? 'border-brand-primary bg-brand-primary text-white' : 'border-brand-border bg-white text-slate-700 hover:bg-slate-50'}`}>
            {item.step}. {item.label}
          </button>
        ))}
      </nav>

      {error && <Alert variant="error">{error}</Alert>}

      <form onSubmit={(e) => { e.preventDefault(); saveDrive(false); }} className="grid gap-6 xl:grid-cols-[1fr_300px] items-start">
        <div className="space-y-6">
          {step === 1 && (
            <section className={`${panel} space-y-4`} aria-labelledby="role-heading">
              <h2 id="role-heading" className="text-lg font-semibold text-slate-900">1. Company & role</h2>
              {!id && colleges.length > 1 && (
                <Select label="College" name="college" value={collegeId} onChange={(e) => setCollegeId(e.target.value)}>
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Role title" name="title" required value={details.title} onChange={setD('title')} placeholder="Graduate Engineer Trainee" />
                <Input label="Company" name="company_name" required value={details.company_name} onChange={setD('company_name')} placeholder="Acme Tech" />
                <Select label="Type" name="job_type" value={details.job_type} onChange={setD('job_type')}>
                  {JOB_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
                <Select label="Drive type" name="drive_type" value={details.drive_type} onChange={setD('drive_type')}>
                  <option value="on_campus">On-campus</option>
                  <option value="off_campus">Off-campus</option>
                  <option value="pool_campus">Pool campus</option>
                </Select>
                <Select label="Work mode" name="work_mode" value={details.work_mode} onChange={setD('work_mode')}>
                  <option value="onsite">On-site</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="remote">Remote</option>
                </Select>
                <Input label="Location" name="location" value={details.location} onChange={setD('location')} placeholder="Bengaluru / Hybrid" />
                <Input label="Pay or CTC" name="compensation" value={details.compensation} onChange={setD('compensation')} placeholder="For example 6 LPA" />
                <Input label="Vacancies" name="vacancies" type="number" min="1" value={details.vacancies} onChange={setD('vacancies')} placeholder="Optional" />
                <Input label="Company website" name="company_website" value={details.company_website} onChange={setD('company_website')} placeholder="https://company.com" />
                <Input label="Recruiter contact (TPU only)" name="recruiter_contact" value={details.recruiter_contact} onChange={setD('recruiter_contact')} placeholder="Hidden from students" />
              </div>
              <Textarea label="Description" name="description" rows={3} value={details.description} onChange={setD('description')}
                placeholder="Role summary, bond or service agreement if any." />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Mandatory skills" name="mandatory_skills" value={details.mandatory_skills} onChange={setD('mandatory_skills')} placeholder="Python, SQL" />
                <Input label="Preferred skills" name="preferred_skills" value={details.preferred_skills} onChange={setD('preferred_skills')} placeholder="React, Docker" />
              </div>
            </section>
          )}

          {step === 2 && (
            <section className={`${panel} space-y-4`} aria-labelledby="rules-heading">
              <h2 id="rules-heading" className="text-lg font-semibold text-slate-900">2. Who can apply (Eligibility)</h2>
              <p className="text-sm text-slate-600">Leave a box empty if there is no rule on it. Students missing academic data are marked Needs review.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Batches" name="batches" value={criteria.batches} onChange={setC('batches')} placeholder="2026, 2027" />
                <Input label="Degrees" name="degrees" value={criteria.degrees} onChange={setC('degrees')} placeholder="B.Tech, MCA" />
              </div>
              <Input label="Branches" name="branches" value={criteria.branches} onChange={setC('branches')} placeholder="CSE, IT, ECE (leave blank for all)" />
              <div className="grid gap-4 sm:grid-cols-2">
                <ScoreRule label="Minimum CGPA" field="min_cgpa" scale="cgpa_scale" scales={CGPA_SCALES} form={criteria} set={setC} />
                <ScoreRule label="Minimum 10th" field="min_tenth" scale="tenth_scale" scales={SCORE_SCALES} form={criteria} set={setC} />
                <ScoreRule label="Minimum 12th" field="min_twelfth" scale="twelfth_scale" scales={SCORE_SCALES} form={criteria} set={setC} />
                <ScoreRule label="Minimum diploma" field="min_diploma" scale="diploma_scale" scales={SCORE_SCALES} form={criteria} set={setC} />
                <Input label="Active backlogs allowed" name="max_active_backlogs" inputMode="numeric" value={criteria.max_active_backlogs} onChange={setC('max_active_backlogs')} placeholder="0 for none" />
                <Input label="Backlogs ever allowed" name="max_historical_backlogs" inputMode="numeric" value={criteria.max_historical_backlogs} onChange={setC('max_historical_backlogs')} placeholder="No rule" />
                <Input label="Gap allowed (months)" name="max_gap_months" inputMode="numeric" value={criteria.max_gap_months} onChange={setC('max_gap_months')} placeholder="No rule" />
              </div>
            </section>
          )}

          {step === 3 && (
            <section className={`${panel} space-y-4`} aria-labelledby="schedule-heading">
              <h2 id="schedule-heading" className="text-lg font-semibold text-slate-900">3. Schedule & rounds</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <Input label="Registration opens" name="registration_open_at" type="datetime-local" value={details.registration_open_at} onChange={setD('registration_open_at')} />
                <Input label="Registration deadline" name="deadline" type="datetime-local" value={details.deadline} onChange={setD('deadline')} />
                <Input label="Withdrawal deadline" name="withdrawal_deadline" type="datetime-local" value={details.withdrawal_deadline} onChange={setD('withdrawal_deadline')} />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium text-slate-800">Recruitment rounds</h3>
                  <Button type="button" size="sm" variant="outline" onClick={() => setDetails((d) => ({ ...d, rounds: [...d.rounds, { name: '', kind: 'technical', venue_or_link: '', instructions: '' }] }))}>
                    Add round
                  </Button>
                </div>
                {details.rounds.map((r, idx) => (
                  <div key={idx} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-3">
                    <Input label={`Round ${idx + 1} name`} value={r.name} onChange={(e) => setDetails((d) => ({ ...d, rounds: d.rounds.map((item, i) => i === idx ? { ...item, name: e.target.value } : item) }))} placeholder="Technical Interview" />
                    <Select label="Round type" value={r.kind} onChange={(e) => setDetails((d) => ({ ...d, rounds: d.rounds.map((item, i) => i === idx ? { ...item, kind: e.target.value } : item) }))}>
                      <option value="ppt">Pre-placement talk</option>
                      <option value="assessment">Assessment</option>
                      <option value="gd">Group discussion</option>
                      <option value="technical">Technical interview</option>
                      <option value="hr">HR interview</option>
                      <option value="custom">Custom</option>
                    </Select>
                    <Input label="Venue or link" value={r.venue_or_link || ''} onChange={(e) => setDetails((d) => ({ ...d, rounds: d.rounds.map((item, i) => i === idx ? { ...item, venue_or_link: e.target.value } : item) }))} placeholder="Auditorium / Meet URL" />
                  </div>
                ))}
              </div>
            </section>
          )}

          {step === 4 && (
            <section className={`${panel} space-y-4`} aria-labelledby="reg-heading">
              <h2 id="reg-heading" className="text-lg font-semibold text-slate-900">4. Registration settings</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="Registration method" name="registration_method" value={details.registration_method} onChange={setD('registration_method')}>
                  <option value="aspirepath">AspirePath only</option>
                  <option value="external">External link only</option>
                  <option value="both">AspirePath + external link</option>
                </Select>
                <Input label="Registration cap" name="registration_cap" type="number" min="1" value={details.registration_cap} onChange={setD('registration_cap')} placeholder="Unlimited" />
                {['external', 'both'].includes(details.registration_method) && (
                  <Input label="External registration URL" name="external_registration_url" value={details.external_registration_url} onChange={setD('external_registration_url')} placeholder="https://forms.example.com/..." />
                )}
                <Input label="Required documents" name="required_documents" value={details.required_documents} onChange={setD('required_documents')} placeholder="Resume, College ID" />
              </div>
              <Textarea label="Participation consent note" name="consent_text" rows={2} value={details.consent_text} onChange={setD('consent_text')} placeholder="Optional declaration students agree to when applying." />
            </section>
          )}

          {step === 5 && (
            <section className={`${panel} space-y-3`} aria-labelledby="preview-heading">
              <h2 id="preview-heading" className="text-lg font-semibold text-slate-900">5. Shortlist preview</h2>
              {counts ? (
                <dl className="grid gap-3 sm:grid-cols-4 text-sm">
                  <div className="rounded-lg border p-3"><dt className="text-slate-500">Eligible</dt><dd className="text-xl font-bold text-emerald-700">{counts.eligible}</dd></div>
                  <div className="rounded-lg border p-3"><dt className="text-slate-500">Needs review</dt><dd className="text-xl font-bold text-amber-700">{counts.needs_review}</dd></div>
                  <div className="rounded-lg border p-3"><dt className="text-slate-500">Not eligible</dt><dd className="text-xl font-bold text-slate-700">{counts.ineligible}</dd></div>
                  <div className="rounded-lg border p-3"><dt className="text-slate-500">Total linked</dt><dd className="text-xl font-bold text-slate-900">{preview.total}</dd></div>
                </dl>
              ) : <p className="text-sm text-slate-500">Loading matching student counts...</p>}
            </section>
          )}

          {step === 6 && (
            <section className={`${panel} space-y-3`} aria-labelledby="review-heading">
              <h2 id="review-heading" className="text-lg font-semibold text-slate-900">6. Review & publish</h2>
              <p className="text-sm text-slate-700"><strong>{details.title || 'Untitled role'}</strong> at <strong>{details.company_name || 'Company'}</strong> ({details.job_type})</p>
              {publishErrors.length > 0 && (
                <Alert variant="error">
                  <ul className="list-disc pl-4 text-xs space-y-1">{publishErrors.map((e) => <li key={e}>{e}</li>)}</ul>
                </Alert>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" isLoading={saving} onClick={() => saveDrive(false)}>Save as draft</Button>
                {(!drive || drive.status === 'draft') && (
                  <Button type="button" isLoading={saving} disabled={publishErrors.length > 0} onClick={() => saveDrive(true)}>Publish drive</Button>
                )}
              </div>
            </section>
          )}

          <div className="flex justify-between">
            <Button type="button" variant="outline" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>Previous step</Button>
            {step < 6 && <Button type="button" onClick={() => setStep((s) => Math.min(6, s + 1))}>Next step</Button>}
          </div>
        </div>

        <aside className={`${panel} space-y-4 xl:sticky xl:top-20`} aria-label="Matching students preview">
          <h2 className="text-sm font-semibold text-slate-900">Students who match now</h2>
          {preview?.error && <p className="text-xs text-red-700">{preview.error}</p>}
          {counts ? (
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-600">Eligible</dt><dd className="font-semibold text-emerald-700">{counts.eligible}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">Needs review</dt><dd className="font-semibold text-amber-700">{counts.needs_review}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">Not eligible</dt><dd className="font-semibold text-slate-600">{counts.ineligible}</dd></div>
              <div className="flex justify-between border-t border-slate-100 pt-2"><dt className="text-slate-600">Linked students</dt><dd className="font-semibold text-slate-900">{preview.total}</dd></div>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Checking your linked students...</p>
          )}
          <Button type="submit" fullWidth isLoading={saving}>{id ? 'Save changes' : 'Save as draft'}</Button>
        </aside>
      </form>
    </div>
  );
}
