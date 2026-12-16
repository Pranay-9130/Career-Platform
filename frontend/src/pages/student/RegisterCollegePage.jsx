import React, { useCallback, useEffect, useState } from 'react';
import { Building2, CheckCircle2, Clock } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import LinkButton from '@/components/common/LinkButton';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { institutionService } from '@/services/institutionService';
import { apiError, parseDomains, validateCollegeRequest } from '@/utils/institutions';
import { CodeForm } from './MyCollegePage';

const panel = 'rounded-xl border border-brand-border bg-white p-5 sm:p-6';
const EMPTY = {
  college_name: '', city: '', state: '', website: '', domains: '', official_email: '', designation: '',
  phone: '', student_count: '', grading_scale: '', note: '',
};

function Steps() {
  return (
    <ol className="grid gap-3 text-sm sm:grid-cols-3">
      {[
        ['Tell us about the college', 'Name, city and the email domains your college uses.'],
        ['Confirm your official email', 'We send a code to your college email to prove you work there.'],
        ['AspirePath checks it', 'Once approved you get the placement dashboard and can invite students.'],
      ].map(([title, body], index) => (
        <li key={title} className="rounded-xl border border-brand-border bg-white p-4">
          <p className="text-xs font-semibold tabular-nums text-brand-primary">Step {index + 1}</p>
          <p className="mt-1 font-semibold text-slate-900">{title}</p>
          <p className="mt-1 text-slate-600">{body}</p>
        </li>
      ))}
    </ol>
  );
}

function RequestForm({ previous, onSent }) {
  const [form, setForm] = useState(() => (previous ? {
    ...EMPTY, ...previous, domains: (previous.domains || []).join(', '), student_count: previous.student_count ?? '',
    state: previous.state || '', website: previous.website || '', phone: previous.phone || '',
    grading_scale: previous.grading_scale || '', note: previous.note || '',
  } : EMPTY));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const found = validateCollegeRequest(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setError('');
    try {
      await institutionService.requestCollege({
        college_name: form.college_name.trim(), city: form.city.trim(), state: form.state.trim() || null,
        website: form.website.trim() || null, domains: parseDomains(form.domains),
        official_email: form.official_email.trim(), designation: form.designation.trim(),
        phone: form.phone.trim() || null, student_count: form.student_count ? Number(form.student_count) : null,
        grading_scale: form.grading_scale || null, note: form.note.trim() || null,
      });
      await onSent();
    } catch (err) {
      setError(apiError(err, 'Could not send the request. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`${panel} space-y-5`} onSubmit={submit} noValidate>
      {error && <Alert variant="error">{error}</Alert>}
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-slate-900">College</legend>
        <Input name="college_name" label="College name" required value={form.college_name} onChange={set('college_name')} error={errors.college_name} containerClassName="sm:col-span-2" />
        <Input name="city" label="City" required value={form.city} onChange={set('city')} error={errors.city} />
        <Input name="state" label="State" value={form.state} onChange={set('state')} />
        <Input name="website" label="Website" placeholder="https://" value={form.website} onChange={set('website')} error={errors.website} />
        <Input name="student_count" label="Number of students (about)" inputMode="numeric" value={form.student_count} onChange={set('student_count')} error={errors.student_count} />
        <Input name="domains" label="Official email domains" required placeholder="aurora.edu.in, staff.aurora.edu.in" value={form.domains}
          onChange={set('domains')} error={errors.domains} helperText="The part after @ in college emails. Separate with commas."
          containerClassName="sm:col-span-2" />
        <Select name="grading_scale" label="CGPA scale" value={form.grading_scale} onChange={set('grading_scale')}>
          <option value="">Not sure</option>
          <option value="10">Out of 10</option>
          <option value="4">Out of 4</option>
          <option value="100">Percentage</option>
        </Select>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-slate-900">You</legend>
        <Input name="official_email" label="Your official email" type="email" required value={form.official_email} onChange={set('official_email')}
          error={errors.official_email} helperText="We send a code here." />
        <Input name="designation" label="Your designation" required placeholder="Training and placement officer" value={form.designation}
          onChange={set('designation')} error={errors.designation} />
        <Input name="phone" label="Phone (optional)" type="tel" value={form.phone} onChange={set('phone')} />
      </fieldset>
      <Textarea name="note" label="Anything we should know (optional)" rows={3} value={form.note} onChange={set('note')}
        placeholder="For example: we want to run the 2027 batch placements here." />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={busy}>Send request</Button>
        <p className="text-xs text-slate-500">Nothing is created until AspirePath approves the request.</p>
      </div>
    </form>
  );
}

export default function RegisterCollegePage() {
  const [request, setRequest] = useState(undefined);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setRequest(await institutionService.myCollegeRequest());
    } catch (err) {
      setRequest(null);
      setMessage({ type: 'error', text: apiError(err, 'Could not load your request.') });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (key, action, success) => {
    setBusy(key);
    setMessage({ type: '', text: '' });
    try {
      await action();
      if (success) setMessage({ type: 'success', text: success });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Something went wrong. Try again.') });
    } finally {
      setBusy('');
    }
  };

  const status = request?.status;
  const showForm = request === null || editing || ['rejected', 'cancelled'].includes(status);

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Add your college</h1>
        <p className="mt-1 text-sm text-slate-600">
          For placement officers. Bring your college to AspirePath and run campus drives with eligibility checked for every student.
        </p>
      </div>
      <Steps />
      {message.text && <Alert variant={message.type}>{message.text}</Alert>}
      {request === undefined && <p className="text-sm text-slate-500">Loading...</p>}

      {status === 'rejected' && !editing && (
        <Alert variant="warning" title={`Your request for ${request.college_name} was not approved`}>
          {request.reason} You can fix the details and send it again below.
        </Alert>
      )}

      {status === 'pending_email' && (
        <section className={`${panel} space-y-4`}>
          <h2 className="font-semibold text-slate-900">Confirm your email for {request.college_name}</h2>
          <CodeForm
            email={request.official_email}
            busy={busy}
            onVerify={(code) => run('verify', () => institutionService.verifyCollegeRequest(request.id, code),
              'Email confirmed. AspirePath will check your request.')}
            onResend={() => run('resend', () => institutionService.resendCollegeRequestCode(request.id), 'We sent a new code.')}
          />
          <Button variant="ghost" size="sm" isLoading={busy === 'cancel'}
            onClick={() => run('cancel', () => institutionService.cancelCollegeRequest(request.id), 'Request cancelled.')}>
            Cancel request
          </Button>
        </section>
      )}

      {status === 'pending_approval' && (
        <section className={`${panel} flex flex-wrap items-start gap-4`}>
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900">{request.college_name} is waiting for approval</h2>
            <p className="mt-1 text-sm text-slate-600">
              Your email {request.official_email} is confirmed. AspirePath checks the college and tells you here and in your notices.
            </p>
            <p className="mt-2 text-xs text-slate-500">Domains: {request.domains.join(', ')}</p>
          </div>
          <Button variant="outline" size="sm" isLoading={busy === 'cancel'}
            onClick={() => run('cancel', () => institutionService.cancelCollegeRequest(request.id), 'Request cancelled.')}>
            Cancel request
          </Button>
        </section>
      )}

      {status === 'approved' && (
        <section className={`${panel} flex flex-wrap items-center gap-4`}>
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900">{request.college_name} is on AspirePath</h2>
            <p className="mt-1 text-sm text-slate-600">You are its placement staff. Create the first drive and invite students.</p>
          </div>
          <LinkButton to="/placement" leftIcon={Building2}>Open placement dashboard</LinkButton>
        </section>
      )}

      {showForm && request !== undefined && (
        <RequestForm previous={status === 'rejected' ? request : null} onSent={async () => {
          setEditing(false);
          await load();
          setMessage({ type: 'success', text: 'We sent a code to your official email.' });
        }} />
      )}
    </div>
  );
}
