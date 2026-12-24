import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Clock, KeyRound, MailCheck } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { useAuth } from '@/context/AuthContext';
import { institutionService } from '@/services/institutionService';
import { placementProfileService } from '@/services/placementProfileService';
import { PROFILE_STATUS_META } from '@/utils/placementProfile';
import {
  apiError,
  changeSummary,
  changeView,
  cleanCode,
  emptyLinkForm,
  linkView,
  startingLinkForm,
  statusInfo,
  validateFacultyForm,
  validateLinkForm,
  validateRecoveryEmail,
} from '@/utils/institutions';

const panel = 'rounded-xl border border-brand-border bg-white p-5 sm:p-6';

export function CodeForm({ email, onVerify, onResend, onEdit, busy }) {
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

function StudentLinkForm({ colleges, link, initial, onSubmit, busy, busyKey = 'link', submitLabel, onCancel }) {
  const [form, setForm] = useState(() => initial || emptyLinkForm(link));
  const [route, setRoute] = useState('institutional');
  const college = colleges.find((item) => item.id === form.institution_id);
  const methods = [ ['institutional', college?.institutional_otp_enabled ?? true, 'Institutional email'], ['roster', college?.roster_enabled, 'Authorized student roster'], ['manual', college?.manual_enabled, 'Manual review'] ].filter(([, enabled]) => enabled);
  const selectedRoute = busyKey === 'change' ? 'institutional' : methods.some(([id]) => id === route) ? route : methods[0]?.[0];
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
        if (selectedRoute !== 'institutional') delete found.college_email;
        setErrors(found);
        if (Object.keys(found).length === 0 && selectedRoute) onSubmit(busyKey === 'change' ? form : { ...form, verification_route: selectedRoute });
      }}
    >
      <Select label="College" name="institution_id" value={form.institution_id} onChange={set('institution_id')}
        error={errors.institution_id}>
        <option value="">Choose your college</option>
        {colleges.map((college) => (
          <option key={college.id} value={college.id}>{college.name}</option>
        ))}
      </Select>
      {busyKey !== 'change' && college && (
        <Select label="Verification method" value={selectedRoute || ''} onChange={(event) => setRoute(event.target.value)}>
          {methods.map(([id, , label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
      )}
      {selectedRoute !== 'institutional' && <p className="text-sm text-slate-600">We will use your AspirePath login email. If it is not verified yet, we send it a code first. {selectedRoute === 'roster' ? 'Enter the roll number recorded by your college.' : 'An administrator will review your request.'}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {selectedRoute === 'institutional' && <Input label="College email" name="college_email" type="email" autoComplete="email"
          placeholder="you@college.edu.in" value={form.college_email} onChange={set('college_email')}
          error={errors.college_email} helperText="The email your college gave you." />}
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
        <Button type="submit" isLoading={busy === busyKey}>{selectedRoute === 'institutional' ? (submitLabel || 'Continue') : 'Submit verification'}</Button>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

function useRunner(onChanged) {
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const run = async (key, action, success) => {
    setBusy(key);
    setMessage({ type: '', text: '' });
    try {
      const result = await action();
      if (success) setMessage({ type: 'success', text: typeof success === 'function' ? success(result) : success });
      await onChanged();
      return true;
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Something went wrong. Try again.') });
      return false;
    } finally {
      setBusy('');
    }
  };
  return { busy, message, setMessage, run };
}

function ChangeSection({ colleges, link, request, onChanged }) {
  const [open, setOpen] = useState(false);
  const { busy, message, setMessage, run } = useRunner(onChanged);
  const view = changeView(request);
  const summary = changeSummary(request);

  return (
    <div className="mt-5 border-t border-slate-100 pt-5 space-y-3">
      {message.text && <Alert variant={message.type} onClose={() => setMessage({ type: '', text: '' })}>{message.text}</Alert>}

      {(view === 'code' || view === 'waiting') && !open && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-slate-900">Change you asked for</p>
          <ul className="space-y-1 text-sm text-slate-700">
            {summary.map((line) => <li key={line}>{line}</li>)}
          </ul>
          {view === 'code' ? (
            <CodeForm
              email={request.new_email}
              busy={busy}
              onEdit={() => setOpen(true)}
              onVerify={(code) => run('verify', () => institutionService.verifyChangeCode(code),
                'Email confirmed. An admin will check your change.')}
              onResend={() => run('resend', () => institutionService.resendChangeCode(), 'We sent a new code.')}
            />
          ) : (
            <p className="flex gap-2 text-sm text-slate-700">
              <Clock className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
              An admin will check this change. Your link keeps the current details until then.
            </p>
          )}
          <Button variant="ghost" size="sm" isLoading={busy === 'cancel'}
            onClick={() => run('cancel', () => institutionService.cancelChange(), 'Change cancelled.')}>
            Cancel this change
          </Button>
        </div>
      )}

      {view === 'rejected' && !open && (
        <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
          Your last change was not approved.{request.reason ? ` Reason: ${request.reason}` : ''}
        </div>
      )}

      {open ? (
        <>
          <p className="text-sm text-slate-700">
            Moved college, got a new college email or a new roll number? Send the new details. An admin checks every
            change, and a new college email needs a code first.
          </p>
          <StudentLinkForm
            colleges={colleges}
            link={link}
            busy={busy}
            busyKey="change"
            submitLabel="Ask for this change"
            onCancel={() => setOpen(false)}
            onSubmit={(form) => run('change', () => institutionService.requestChange(form),
              (row) => (row.status === 'pending_email'
                ? `We sent a code to ${row.new_email}.`
                : 'Change sent.')).then((ok) => ok && setOpen(false))}
          />
        </>
      ) : (
        (view === 'none' || view === 'rejected') && (
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Change college details</Button>
        )
      )}
    </div>
  );
}

function RecoverySection({ recovery, loginEmail, onChanged }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const { busy, message, setMessage, run } = useRunner(onChanged);
  if (!recovery || (!recovery.needed && !recovery.email && !recovery.pending_email)) return null;
  const showForm = open || (recovery.needed && !recovery.pending_email);

  return (
    <section className={panel} aria-labelledby="recovery-heading">
      <h2 id="recovery-heading" className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <KeyRound className="h-5 w-5 text-slate-500" aria-hidden="true" />
        Recovery email
      </h2>
      {recovery.needed ? (
        <p className="mt-1 text-sm text-slate-600">
          You sign in with a college email. Add a personal email so you can still reset your password after you
          leave college.
        </p>
      ) : (
        recovery.email && (
          <p className="mt-1 text-sm text-slate-600">
            Password reset codes can also go to <strong>{recovery.email}</strong>.
          </p>
        )
      )}
      {message.text && <Alert variant={message.type} className="mt-4" onClose={() => setMessage({ type: '', text: '' })}>{message.text}</Alert>}

      {recovery.pending_email && !open && (
        <div className="mt-4">
          <CodeForm
            email={recovery.pending_email}
            busy={busy}
            onEdit={() => setOpen(true)}
            onVerify={(code) => run('verify', () => institutionService.verifyRecoveryCode(code), 'Recovery email saved.')}
            onResend={() => run('resend', () => institutionService.resendRecoveryCode(), 'We sent a new code.')}
          />
        </div>
      )}

      {showForm ? (
        <form
          className="mt-4 space-y-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const problem = validateRecoveryEmail(email, loginEmail);
            setError(problem);
            if (problem) return;
            run('add', () => institutionService.addRecoveryEmail(email.trim()),
              `We sent a code to ${email.trim().toLowerCase()}.`).then((ok) => ok && (setOpen(false), setEmail('')));
          }}
        >
          <Input label="Personal email" name="recovery_email" type="email" autoComplete="email"
            placeholder="you@gmail.com" value={email} onChange={(event) => setEmail(event.target.value)}
            error={error} containerClassName="max-w-md" />
          <div className="flex gap-2">
            <Button type="submit" isLoading={busy === 'add'}>Send code</Button>
            {open && <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>}
          </div>
        </form>
      ) : (
        !recovery.pending_email && (
          <Button className="mt-4" variant="outline" size="sm" onClick={() => setOpen(true)}>Use a different email</Button>
        )
      )}
    </section>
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
    } catch (err) {
      setMessage({ type: 'error', text: apiError(err, 'Something went wrong. Try again.') });
      setBusy('');
      return false;
    }
    if (success) setMessage({ type: 'success', text: success });
    // The request went through; a failed refresh of the list must not show it as failed.
    try {
      await onChanged();
    } catch {
      if (!success) setMessage({ type: 'error', text: 'Done, but the list did not refresh. Reload the page.' });
    } finally {
      setBusy('');
    }
    return true;
  };

  return (
    <section className={panel} aria-labelledby="faculty-heading">
      <h2 id="faculty-heading" className="text-base font-semibold text-slate-900">Placement staff access</h2>
      <p className="mt-1 text-sm text-slate-600">
        For placement officers and faculty. An AspirePath admin checks every request before access is given.
      </p>
      <p className="mt-1 text-sm text-slate-600">
        College not on AspirePath yet? <Link to="/register-college" className="font-medium text-brand-primary underline">Add your college</Link> and become its first placement staff member.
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
  const navigate = useNavigate();
  const { user } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [mine, setMine] = useState({ student: null, faculty: [] });
  const [profileState, setProfileState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  const load = useCallback(async () => {
    const [list, me] = await Promise.all([
      institutionService.listColleges(),
      institutionService.getMine(),
    ]);
    // Membership recovery can prefill/create the placement profile, so read lightweight state after linking settles.
    const state = await placementProfileService.getState().catch(() => null);
    setColleges(Array.isArray(list) ? list : []);
    setMine(me || { student: null, faculty: [] });
    setProfileState(state);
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
      if (student.status === 'approved' && (key === 'link' || key === 'verify')) {
        navigate('/placement-profile', { state: { collegeLinked: student.institution_name } });
        return;
      }
      if (success) setMessage({ type: 'success', text: success(student) });
    } catch (err) {
      // A refused request can still change the saved status, so show the current one.
      if ([403, 409].includes(err.response?.status)) await load().catch(() => {});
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
                initial={startingLinkForm(link, mine.suggested_college, user?.email)}
                submitLabel={mine.suggested_college && !link ? 'Link my college' : 'Send code to my college email'}
                onSubmit={(form) => run('link', () => institutionService.linkCollege(form), (row) => {
                  if (row.status === 'pending_email') return `We sent a code to ${row.institutional_email}.`;
                  if (row.status === 'approved') return 'Your college link is approved.';
                  return 'Your college placement team will review your membership.';
                })}
              />
            )}

            {colleges.length > 0 && view === 'form' && mine.suggested_college && !link && (
              <p className="mt-3 text-xs text-slate-500">
                Your login email is from {mine.suggested_college.name}, so we filled it in. It is already confirmed,
                so no code is needed for it.
              </p>
            )}

            {view === 'code' && (
              <CodeForm
                email={link.institutional_email}
                busy={busy}
                onEdit={() => setEditing(true)}
                onVerify={(code) => run('verify', () => institutionService.verifyStudentCode(code),
                  (row) => (row.status === 'approved' ? 'Your college link is approved.' : 'Email confirmed. Your college placement team will review your membership.'))}
                onResend={() => run('resend', () => institutionService.resendStudentCode(), () => 'We sent a new code.')}
              />
            )}

            {view === 'waiting' && (
              <div className="space-y-4">
                <div className="flex gap-3 text-sm text-slate-700">
                  <Clock className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                  <p>
                    Your email is confirmed. Your college placement team will check your link to <strong>{link.institution_name}</strong>
                    {' '}(roll number {link.roll_number}). You will get a notification when it is done.
                  </p>
                </div>

                {profileState?.essential_complete ? (
                  <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <p className="font-medium">
                        Your Essential Placement Profile is completed. You will receive a notification once your college linking request is approved.
                      </p>
                    </div>
                    {!profileState.complete && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/80 pt-3">
                        <p className="text-xs text-emerald-800">
                          Next: complete your Advanced Placement Profile ({profileState.placement_percent ?? 0}% complete), required for campus drive shortlisting.
                        </p>
                        <Link
                          to="/placement-profile?mode=advanced"
                          className="inline-flex items-center justify-center rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100/60"
                        >
                          Complete Advanced Profile
                        </Link>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/60 p-4 sm:p-5">
                    <h3 className="text-base font-semibold text-slate-900">Complete your Placement Profile</h3>
                    <p className="text-sm text-slate-700">
                      While your college verification is in progress, please complete your Placement Profile to be ready for upcoming campus placement drives, mock tests and mock interviews.
                    </p>
                    <Link
                      to="/placement-profile"
                      className="inline-flex items-center justify-center rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-primary/90"
                    >
                      Complete Placement Profile
                    </Link>
                  </div>
                )}
              </div>
            )}

            {view === 'approved' && (
              <div className="space-y-4">
                <dl className="grid gap-3 sm:grid-cols-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2 sm:col-span-3 text-emerald-700">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    <span className="font-medium">College linked successfully: {link.institution_name}</span>
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">Verified</span>
                  </div>
                  <div><dt className="text-slate-500">College</dt><dd className="font-medium text-slate-900">{link.institution_name}</dd></div>
                  <div><dt className="text-slate-500">{(link.verification_route || 'institutional') === 'institutional' ? 'College email' : 'Verified email'}</dt><dd className="font-medium text-slate-900 break-all">{link.institutional_email}</dd></div>
                  <div><dt className="text-slate-500">Roll number</dt><dd className="font-medium text-slate-900">{link.roll_number}</dd></div>
                </dl>
                {(() => {
                  const statusMeta = PROFILE_STATUS_META[profileState?.profile_status] || null;
                  const pct = profileState?.placement_percent ?? null;
                  const essDone = Boolean(profileState?.essential_complete);
                  const fullDone = Boolean(profileState?.complete);
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50/60 p-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-slate-900">Placement Profile{pct != null ? ` (${pct}% complete)` : ''}</p>
                          {statusMeta && <Badge variant={statusMeta.variant} size="sm">{statusMeta.label}</Badge>}
                        </div>
                        <p className="text-xs text-slate-600">
                          {fullDone
                            ? 'Your full placement profile is complete and ready for campus drive shortlisting.'
                            : essDone
                              ? 'Your Essential Profile is sufficient for college linking and mock tests. Complete the Advanced Profile (all 8 sections) to unlock campus drive shortlisting.'
                              : 'Complete your Essential Profile for college linking and mock tests, then finish the Advanced Profile (all 8 sections) for campus drive shortlisting.'}
                        </p>
                      </div>
                      <Link
                        to={essDone && !fullDone ? '/placement-profile?mode=advanced' : '/placement-profile'}
                        className="inline-flex items-center justify-center rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white hover:bg-brand-primary/90"
                      >
                        {fullDone ? 'View Placement Profile' : essDone ? 'Complete Advanced Profile' : 'Complete Placement Profile'}
                      </Link>
                    </div>
                  );
                })()}
              </div>
            )}

            {view === 'approved' && (
              <ChangeSection colleges={colleges} link={link} request={mine.change_request} onChanged={load} />
            )}

            {view === 'turned-down' && (
              <div className="space-y-3 text-sm text-slate-700">
                <p>
                  Your link to <strong>{link.institution_name}</strong> was {link.status === 'revoked' ? 'removed' : 'not approved'}.
                </p>
                {link.reason && <p className="rounded-lg bg-slate-50 p-3">Reason: {link.reason}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" leftIcon={MailCheck} onClick={() => setEditing(true)}>Fix and send again</Button>
                  {!profileState?.essential_complete && (
                    <Link
                      to="/placement-profile"
                      className="inline-flex items-center justify-center rounded-lg border border-brand-border bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Complete Placement Profile
                    </Link>
                  )}
                </div>
              </div>
            )}
          </section>

          <RecoverySection recovery={mine.recovery} loginEmail={user?.email} onChanged={load} />

          <FacultySection colleges={colleges} requests={mine.faculty || []} onChanged={load} />
        </>
      )}
    </div>
  );
}
