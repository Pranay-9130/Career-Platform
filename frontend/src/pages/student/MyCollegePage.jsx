import React, { useCallback, useEffect, useState } from 'react';
import { Building2, CheckCircle2, Clock, MailCheck } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { institutionService } from '@/services/institutionService';
import {
  apiError,
  cleanCode,
  emptyLinkForm,
  linkView,
  statusInfo,
  validateFacultyForm,
  validateLinkForm,
} from '@/utils/institutions';

const panel = 'rounded-xl border border-brand-border bg-white p-5 sm:p-6';

function CodeForm({ email, onVerify, onResend, onEdit, busy }) {
  const [code, setCode] = useState('');
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onVerify(code);
      }}
    >
      <p className="text-sm text-slate-700">
        We sent a 6 digit code to <strong>{email}</strong>. It works for a few minutes.
      </p>
      <Input
        label="Code from the email"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        onChange={(event) => setCode(cleanCode(event.target.value))}
        containerClassName="max-w-xs"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" isLoading={busy === 'verify'} disabled={code.length !== 6}>Confirm code</Button>
        <Button type="button" variant="outline" isLoading={busy === 'resend'} onClick={onResend}>Send a new code</Button>
        {onEdit && <Button type="button" variant="ghost" onClick={onEdit}>Change details</Button>}
      </div>
    </form>
  );
}

function StudentLinkForm({ colleges, link, onSubmit, busy, onCancel }) {
  const [form, setForm] = useState(() => emptyLinkForm(link));
  const [errors, setErrors] = useState({});
  const set = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
  };

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const found = validateLinkForm(form);
        setErrors(found);
        if (Object.keys(found).length === 0) onSubmit(form);
      }}
    >
      <Select label="College" name="institution_id" value={form.institution_id} onChange={set('institution_id')}
        error={errors.institution_id}>
        <option value="">Choose your college</option>
        {colleges.map((college) => (
          <option key={college.id} value={college.id}>{college.name}</option>
        ))}
      </Select>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="College email" name="college_email" type="email" autoComplete="email"
          placeholder="you@college.edu.in" value={form.college_email} onChange={set('college_email')}
          error={errors.college_email} helperText="The email your college gave you." />
        <Input label="Roll number" name="roll_number" value={form.roll_number} onChange={set('roll_number')}
          error={errors.roll_number} />
      </div>
      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" className="mt-1 h-4 w-4 rounded border-brand-border" checked={form.consent}
          onChange={set('consent')} />
        <span>
          I agree that my college placement team can see my profile, resume and placement details on AspirePath.
        </span>
      </label>
      {errors.consent && <p className="text-xs text-red-600">{errors.consent}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" isLoading={busy === 'link'}>Send code to my college email</Button>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

function FacultySection({ colleges, requests, onChanged }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ institution_id: '', college_email: '', designation: '', proof_note: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const set = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const run = async (key, action, success) => {
    setBusy(key);
    setMessage({ type: '', text: '' });
    try {
      await action();
      if (success) setMessage({ type: 'success', text: success });
      await onChanged();
      return true;
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Something went wrong. Try again.') });
      return false;
    } finally {
      setBusy('');
    }
  };

  return (
    <section className={panel} aria-labelledby="faculty-heading">
      <h2 id="faculty-heading" className="text-base font-semibold text-slate-900">Placement staff access</h2>
      <p className="mt-1 text-sm text-slate-600">
        For placement officers and faculty. An AspirePath admin checks every request before access is given.
      </p>
      {message.text && <Alert variant={message.type} className="mt-4">{message.text}</Alert>}

      {requests.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100">
          {requests.map((request) => {
            const info = statusInfo(request.status);
            return (
              <li key={request.id} className="py-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{request.institution_name}</p>
                    <p className="text-xs text-slate-500">{request.designation}, {request.institutional_email}</p>
                  </div>
                  <Badge variant={info.variant} size="sm">{info.label}</Badge>
                </div>
                {request.reason && <p className="text-sm text-slate-600">Reason: {request.reason}</p>}
                {request.status === 'pending_email' && (
                  <CodeForm
                    email={request.institutional_email}
                    busy={busy}
                    onVerify={(code) => run('verify', () => institutionService.verifyFacultyCode(request.id, code),
                      'Email confirmed. An admin will check your request.')}
                    onResend={() => run('resend', () => institutionService.resendFacultyCode(request.id),
                      'We sent a new code.')}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!open ? (
        <Button className="mt-4" variant="outline" onClick={() => setOpen(true)}>Request staff access</Button>
      ) : (
        <form
          className="mt-4 space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const found = validateFacultyForm(form);
            setErrors(found);
            if (Object.keys(found).length) return;
            run('request', () => institutionService.requestFaculty(form),
              'We sent a code to your college email.').then((ok) => ok && setOpen(false));
          }}
        >
          <Select label="College" name="faculty_institution" value={form.institution_id} onChange={set('institution_id')}
            error={errors.institution_id}>
            <option value="">Choose your college</option>
            {colleges.map((college) => <option key={college.id} value={college.id}>{college.name}</option>)}
          </Select>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="College staff email" name="faculty_email" type="email" value={form.college_email}
              onChange={set('college_email')} error={errors.college_email} />
            <Input label="Your role" name="designation" placeholder="Placement officer" value={form.designation}
              onChange={set('designation')} error={errors.designation} />
          </div>
          <Textarea label="How can we confirm your role? (optional)" name="proof_note" rows={3}
            placeholder="For example: name of your head of department, or a link to the staff page."
            value={form.proof_note} onChange={set('proof_note')} />
          <div className="flex gap-2">
            <Button type="submit" isLoading={busy === 'request'}>Send code</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </section>
  );
}

export default function MyCollegePage() {
  const [colleges, setColleges] = useState([]);
  const [mine, setMine] = useState({ student: null, faculty: [] });
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  const load = useCallback(async () => {
    const [list, me] = await Promise.all([institutionService.listColleges(), institutionService.getMine()]);
    setColleges(Array.isArray(list) ? list : []);
    setMine(me || { student: null, faculty: [] });
  }, []);

  useEffect(() => {
    load()
      .catch(() => setMessage({ type: 'error', text: 'Could not load your college details.' }))
      .finally(() => setLoading(false));
  }, [load]);

  const run = async (key, action, success) => {
    setBusy(key);
    setMessage({ type: '', text: '' });
    try {
      const student = await action();
      setMine((current) => ({ ...current, student }));
      setEditing(false);
      if (success) setMessage({ type: 'success', text: success(student) });
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Something went wrong. Try again.') });
    } finally {
      setBusy('');
    }
  };

  const link = mine.student;
  const view = linkView(link, editing);
  const info = link ? statusInfo(link.status) : null;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">My college</h1>
        <p className="text-sm text-slate-600 mt-1">
          Link your account to your college to see campus placement drives. Your college email is used only to
          confirm you study there.
        </p>
      </div>

      {message.text && <Alert variant={message.type} onClose={() => setMessage({ type: '', text: '' })}>{message.text}</Alert>}

      {loading ? (
        <p className="text-sm text-slate-500">Loading...</p>
      ) : (
        <>
          <section className={panel} aria-labelledby="student-heading">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 id="student-heading" className="text-base font-semibold text-slate-900">Student link</h2>
              {info && view !== 'form' && <Badge variant={info.variant} size="sm">{info.label}</Badge>}
            </div>

            {colleges.length === 0 && view === 'form' && (
              <p className="text-sm text-slate-600">
                No colleges are open for linking yet. Check back soon.
              </p>
            )}

            {colleges.length > 0 && view === 'form' && (
              <StudentLinkForm
                colleges={colleges}
                link={link}
                busy={busy}
                onCancel={editing ? () => setEditing(false) : null}
                onSubmit={(form) => run('link', () => institutionService.linkCollege(form),
                  (row) => `We sent a code to ${row.institutional_email}.`)}
              />
            )}

            {view === 'code' && (
              <CodeForm
                email={link.institutional_email}
                busy={busy}
                onEdit={() => setEditing(true)}
                onVerify={(code) => run('verify', () => institutionService.verifyStudentCode(code),
                  (row) => (row.status === 'approved' ? 'Your college link is approved.' : 'Email confirmed. Your college link is waiting for approval.'))}
                onResend={() => run('resend', () => institutionService.resendStudentCode(), () => 'We sent a new code.')}
              />
            )}

            {view === 'waiting' && (
              <div className="flex gap-3 text-sm text-slate-700">
                <Clock className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                <p>
                  Your college email is confirmed. An admin will check your link to <strong>{link.institution_name}</strong>
                  {' '}(roll number {link.roll_number}). You will get a notification when it is done.
                </p>
              </div>
            )}

            {view === 'approved' && (
              <dl className="grid gap-3 sm:grid-cols-3 text-sm">
                <div className="flex gap-2 sm:col-span-3 text-emerald-700">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  <span>You are linked to {link.institution_name}.</span>
                </div>
                <div><dt className="text-slate-500">College</dt><dd className="font-medium text-slate-900">{link.institution_name}</dd></div>
                <div><dt className="text-slate-500">College email</dt><dd className="font-medium text-slate-900 break-all">{link.institutional_email}</dd></div>
                <div><dt className="text-slate-500">Roll number</dt><dd className="font-medium text-slate-900">{link.roll_number}</dd></div>
              </dl>
            )}

            {view === 'turned-down' && (
              <div className="space-y-3 text-sm text-slate-700">
                <p>
                  Your link to <strong>{link.institution_name}</strong> was {link.status === 'revoked' ? 'removed' : 'not approved'}.
                </p>
                {link.reason && <p className="rounded-lg bg-slate-50 p-3">Reason: {link.reason}</p>}
                <Button variant="outline" leftIcon={MailCheck} onClick={() => setEditing(true)}>Fix and send again</Button>
              </div>
            )}
          </section>

          <FacultySection colleges={colleges} requests={mine.faculty || []} onChanged={load} />

          <p className="flex items-center gap-2 text-xs text-slate-500">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            Changing college, college email or roll number after approval needs your placement team. Contact them or
            AspirePath support.
          </p>
        </>
      )}
    </div>
  );
}
