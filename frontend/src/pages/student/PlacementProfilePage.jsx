import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { placementProfileService } from '@/services/placementProfileService';
import { apiError } from '@/utils/institutions';
import {
  BRANCH_OPTIONS,
  DEGREE_OPTIONS,
  CGPA_SCALES,
  JOB_TYPES,
  PLACEMENT_STATUSES,
  SCORE_SCALES,
  TOTAL_STEPS,
  TWELFTH_ROUTES,
  addTag,
  displayValue,
  editedVerifiedFields,
  formFromValues,
  stepFromQuery,
  stepPayload,
  validateStep,
} from '@/utils/placementProfile';

const panel = 'rounded-xl border border-brand-border bg-white p-5 sm:p-6';

function Verified({ state }) {
  if (state !== 'verified') return null;
  return (
    <span className="ml-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verified
    </span>
  );
}

function FieldLabel({ children, state }) {
  return <span className="inline-flex items-center">{children}<Verified state={state} /></span>;
}

function Choice({ name, value, options, onChange, legend, error }) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-xs font-semibold text-brand-text">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <label key={String(option.value)}
              className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${checked
                ? 'border-brand-primary bg-brand-veryLight text-brand-primary' : 'border-brand-border text-slate-700 hover:bg-slate-50'}`}>
              <input type="radio" className="sr-only" name={name} checked={checked} onChange={() => onChange(option.value)} />
              {option.label}
            </label>
          );
        })}
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </fieldset>
  );
}

function TagInput({ label, items, onChange, placeholder, helper, limit = 50 }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    onChange(addTag(items, draft, limit));
    setDraft('');
  };
  return (
    <div>
      <div className="flex items-end gap-2">
        <Input label={label} value={draft} placeholder={placeholder} helperText={helper}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault();
              add();
            }
          }} />
        <Button type="button" variant="outline" onClick={add} className="mb-0.5" disabled={!draft.trim()}>Add</Button>
      </div>
      {items.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label={label}>
          {items.map((item) => (
            <li key={item} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1 text-sm text-slate-800">
              {item}
              <button type="button" aria-label={`Remove ${item}`} onClick={() => onChange(items.filter((x) => x !== item))}
                className="rounded-full p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800">
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ScoreRow({ score, scale, label, scales, form, set, errors, verification }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Input label={<FieldLabel state={verification[score]}>{label}</FieldLabel>} inputMode="decimal" name={score}
        value={form[score]} onChange={set(score)} error={errors[score]} />
      <Select label={<FieldLabel state={verification[scale]}>Scale</FieldLabel>} name={scale} value={form[scale]}
        onChange={set(scale)} error={errors[scale]}>
        <option value="">Choose a scale</option>
        {scales.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </Select>
    </div>
  );
}

function StepBody({ step, form, setForm, errors, data }) {
  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const setValue = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const setPref = (field, value) => setForm((current) => ({ ...current, preferences: { ...current.preferences, [field]: value } }));
  const verification = data.verification || {};

  switch (step) {
    case 1:
      return (
        <div className="space-y-4">
          <Input label="Full name" name="full_name" autoComplete="name" value={form.full_name} onChange={set('full_name')}
            error={errors.full_name} />
          <Input label="Email" value={data.email} disabled helperText="Your login email. Change it from your account settings." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Phone number" name="phone" type="tel" autoComplete="tel" inputMode="tel" value={form.phone}
              onChange={set('phone')} error={errors.phone} placeholder="+91 98765 43210" />
            <Input label="Current city" name="current_city" autoComplete="address-level2" value={form.current_city}
              onChange={set('current_city')} />
          </div>
        </div>
      );
    case 2:
      return (
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            {data.college ? (
              <>College: <strong>{data.college.name}</strong> (from your approved college link)</>
            ) : (
              <>No college linked yet. <Link className="font-medium text-brand-primary underline" to="/my-college">Link your college</Link> to see campus drives.</>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={<FieldLabel state={verification.degree}>Degree</FieldLabel>} name="degree" placeholder="B.Tech"
              list="degree-options" value={form.degree} onChange={set('degree')} />
            <Input label={<FieldLabel state={verification.branch}>Branch</FieldLabel>} name="branch"
              placeholder="CSE" list="branch-options" value={form.branch} onChange={set('branch')} />
            <datalist id="degree-options">{DEGREE_OPTIONS.map((d) => <option key={d} value={d} />)}</datalist>
            <datalist id="branch-options">{BRANCH_OPTIONS.map((b) => <option key={b} value={b} />)}</datalist>
            <Input label="Specialization (optional)" name="specialization" value={form.specialization}
              onChange={set('specialization')} />
            <Input label={<FieldLabel state={verification.graduation_year}>Graduation year</FieldLabel>}
              name="graduation_year" inputMode="numeric" placeholder="2027" value={form.graduation_year}
              onChange={set('graduation_year')} error={errors.graduation_year} />
          </div>
        </div>
      );
    case 3:
      return (
        <div className="space-y-5">
          <ScoreRow score="cgpa" scale="cgpa_scale" label="Current CGPA" scales={CGPA_SCALES} {...{ form, set, errors, verification }} />
          <ScoreRow score="tenth_score" scale="tenth_scale" label="10th score" scales={SCORE_SCALES} {...{ form, set, errors, verification }} />
          <Choice name="twelfth_route" legend="After 10th you studied" value={form.twelfth_route} options={TWELFTH_ROUTES}
            onChange={(value) => setValue('twelfth_route', value)} />
          {form.twelfth_route === '12th' && (
            <ScoreRow score="twelfth_score" scale="twelfth_scale" label="12th score" scales={SCORE_SCALES} {...{ form, set, errors, verification }} />
          )}
          {form.twelfth_route === 'diploma' && (
            <ScoreRow score="diploma_score" scale="diploma_scale" label="Diploma score" scales={SCORE_SCALES} {...{ form, set, errors, verification }} />
          )}
          <p className="text-xs text-slate-500">
            Enter scores exactly as on your mark sheet. AspirePath does not convert CGPA to a percentage.
          </p>
        </div>
      );
    case 4:
      return (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Enter 0 if you have none. Leave a box empty only if you are not sure yet.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Input label={<FieldLabel state={verification.active_backlogs}>Active backlogs</FieldLabel>} inputMode="numeric"
              name="active_backlogs" value={form.active_backlogs} onChange={set('active_backlogs')} error={errors.active_backlogs} />
            <Input label={<FieldLabel state={verification.historical_backlogs}>Backlogs ever</FieldLabel>} inputMode="numeric"
              name="historical_backlogs" value={form.historical_backlogs} onChange={set('historical_backlogs')}
              error={errors.historical_backlogs} helperText="Including cleared ones" />
            <Input label={<FieldLabel state={verification.education_gap_months}>Education gap (months)</FieldLabel>}
              inputMode="numeric" name="education_gap_months" value={form.education_gap_months}
              onChange={set('education_gap_months')} error={errors.education_gap_months} />
          </div>
        </div>
      );
    case 5:
      return (
        <TagInput label="Skills" items={form.skills} onChange={(items) => setValue('skills', items)}
          placeholder="For example Python" helper="Press Enter after each skill. These also show on your public profile." />
      );
    case 6:
      return (
        <div className="space-y-4">
          <Choice name="has_experience" legend="Have you done an internship or job?" value={form.has_experience}
            options={[{ value: true, label: 'Yes' }, { value: false, label: 'Not yet' }]}
            onChange={(value) => setValue('has_experience', value)} />
          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            {data.resume?.experience?.length ? (
              <>
                <p className="font-medium text-slate-900">From your resume</p>
                <ul className="mt-1 list-disc pl-5">{data.resume.experience.map((item) => <li key={item}>{item}</li>)}</ul>
              </>
            ) : (
              <p>Add internships and jobs in the <Link className="font-medium text-brand-primary underline" to="/resume-builder">resume builder</Link>. They show here automatically.</p>
            )}
          </div>
        </div>
      );
    case 7:
      return (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            {data.resume?.has_resume ? (
              <><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" /> Resume ready: {data.resume.title}</>
            ) : (
              <>No resume yet. <Link className="font-medium text-brand-primary underline" to="/resume-builder">Build one</Link></>
            )}
          </div>
          <Input label="GitHub" name="github_url" placeholder="https://github.com/your-name" value={form.github_url} onChange={set('github_url')} />
          <Input label="LinkedIn" name="linkedin_url" placeholder="https://linkedin.com/in/your-name" value={form.linkedin_url} onChange={set('linkedin_url')} />
          <Input label="Portfolio or website" name="portfolio_url" value={form.portfolio_url} onChange={set('portfolio_url')} />
        </div>
      );
    case 8:
      return (
        <div className="space-y-5">
          <Select label="Placement status" name="placement_status" value={form.placement_status} onChange={set('placement_status')}>
            <option value="">Choose one</option>
            {PLACEMENT_STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select>
          <TagInput label="Roles you want" items={form.preferences.roles} limit={10}
            onChange={(items) => setPref('roles', items)} placeholder="For example Data analyst" />
          <TagInput label="Preferred locations" items={form.preferences.locations} limit={10}
            onChange={(items) => setPref('locations', items)} placeholder="For example Bengaluru or Remote" />
          <fieldset>
            <legend className="mb-1.5 block text-xs font-semibold text-brand-text">Job types</legend>
            <div className="flex flex-wrap gap-4">
              {JOB_TYPES.map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" className="h-4 w-4 rounded border-brand-border"
                    checked={form.preferences.job_types.includes(option.value)}
                    onChange={(event) => setPref('job_types', event.target.checked
                      ? [...form.preferences.job_types, option.value]
                      : form.preferences.job_types.filter((t) => t !== option.value))} />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <Choice name="open_to_relocate" legend="Open to moving to another city?" value={form.preferences.open_to_relocate}
            options={[{ value: true, label: 'Yes' }, { value: false, label: 'No' }]}
            onChange={(value) => setPref('open_to_relocate', value)} />
        </div>
      );
    default:
      return null;
  }
}

export default function PlacementProfilePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [step, setStep] = useState(1);
  const [errors, setErrors] = useState({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  const apply = useCallback((next) => {
    setData(next);
    setForm(formFromValues(next.values));
  }, []);

  useEffect(() => {
    placementProfileService.getMine()
      .then((next) => {
        apply(next);
        setStep(stepFromQuery(location.search, next.completed_at ? 1 : next.wizard_step));
      })
      .catch((err) => setMessage({ type: 'error', text: apiError(err, 'Could not load your placement profile.') }));
    // Only on first load: later step changes come from the buttons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const edited = useMemo(
    () => (form && data ? editedVerifiedFields(step, form, data.values, data.verification) : []),
    [step, form, data],
  );

  const goTo = (next) => {
    setStep(next);
    setErrors({});
    setNote('');
    navigate({ search: `?step=${next}` }, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const save = async (then) => {
    const found = validateStep(step, form);
    setErrors(found);
    if (Object.keys(found).length) {
      setMessage({ type: 'error', text: 'Please fix the highlighted fields.' });
      return;
    }
    setBusy(then);
    setMessage({ type: '', text: '' });
    try {
      const next = await placementProfileService.saveStep(step, stepPayload(step, form), note);
      apply(next);
      if (next.requested?.length) {
        setMessage({ type: 'info', text: 'Saved. Verified values stay the same until your placement team approves the change.' });
      }
      if (then === 'next' && step < TOTAL_STEPS) goTo(step + 1);
      else if (then === 'later') navigate('/dashboard');
      else if (then === 'next') setMessage({ type: 'success', text: 'Your placement profile is saved.' });
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Could not save. Try again.') });
    } finally {
      setBusy('');
    }
  };

  const cancelChange = async (id) => {
    try {
      await placementProfileService.cancelChange(id);
      apply(await placementProfileService.getMine());
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Could not cancel the request.') });
    }
  };

  if (!data || !form) {
    return (
      <div className="max-w-3xl mx-auto pb-12">
        {message.text ? <Alert variant={message.type}>{message.text}</Alert> : <p className="text-sm text-slate-500">Loading...</p>}
      </div>
    );
  }

  const stepName = data.steps.find((s) => s.step === step)?.name || '';
  const percent = data.progress?.percent ?? 0;
  const reachable = Math.max(data.wizard_step, step);

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      {location.state?.collegeLinked && (
        <Alert variant="success">College linked successfully: {location.state.collegeLinked}. Complete your placement profile to prepare for campus drives.</Alert>
      )}
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Placement profile</h1>
          {data.college?.name && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              {data.college.name} · Verified
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Your college uses these details to check which placement drives you can apply for. Save any time and come back later.
        </p>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 flex-1 max-w-sm overflow-hidden rounded-full bg-slate-100" role="progressbar"
            aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Placement profile complete">
            <div className="h-full rounded-full bg-brand-primary" style={{ width: `${percent}%` }} />
          </div>
          <span className="text-sm text-slate-700">{percent}% complete</span>
        </div>
      </div>

      <nav aria-label="Steps" className="overflow-x-auto">
        <ol className="flex gap-1.5 min-w-max">
          {data.steps.map((s) => {
            const current = s.step === step;
            const open = s.step <= reachable;
            return (
              <li key={s.step}>
                <button type="button" disabled={!open} onClick={() => goTo(s.step)} aria-current={current ? 'step' : undefined}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium ${current
                    ? 'border-brand-primary bg-brand-primary text-white'
                    : open ? 'border-brand-border bg-white text-slate-700 hover:bg-slate-50' : 'border-slate-100 text-slate-400'}`}>
                  {s.step}. {s.name}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {message.text && <Alert variant={message.type} onClose={() => setMessage({ type: '', text: '' })}>{message.text}</Alert>}

      {data.pending_changes?.length > 0 && (
        <section className={panel} aria-labelledby="pending-heading">
          <h2 id="pending-heading" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" /> Changes waiting for your placement team
          </h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {data.pending_changes.map((change) => (
              <li key={change.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {change.label}: {displayValue(change.old_value)} to <strong>{displayValue(change.new_value)}</strong>
                </span>
                <Button size="sm" variant="ghost" onClick={() => cancelChange(change.id)}>Cancel</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form className={panel} noValidate onSubmit={(event) => { event.preventDefault(); save('next'); }}>
        <div className="mb-5 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Step {step} of {TOTAL_STEPS}: {stepName}</h2>
          {data.completed_at && <Badge variant="approved" size="sm">Done once</Badge>}
        </div>

        <StepBody step={step} form={form} setForm={setForm} errors={errors} data={data} />

        {edited.length > 0 && (
          <div className="mt-5 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="text-sm text-amber-900">
              You changed a verified value. It will be sent to your placement team, and the old value stays until they approve.
            </p>
            <Textarea label="Why did it change? (optional)" rows={2} maxLength={1000} value={note}
              onChange={(event) => setNote(event.target.value)} placeholder="For example: semester 6 results are out" />
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
          <Button type="button" variant="ghost" leftIcon={ArrowLeft} disabled={step === 1 || Boolean(busy)}
            onClick={() => goTo(step - 1)}>Back</Button>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" isLoading={busy === 'later'} disabled={Boolean(busy)}
              onClick={() => save('later')}>Save and finish later</Button>
            <Button type="submit" rightIcon={step < TOTAL_STEPS ? ArrowRight : undefined} isLoading={busy === 'next'}
              disabled={Boolean(busy)}>
              {step < TOTAL_STEPS ? 'Save and continue' : 'Save profile'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
