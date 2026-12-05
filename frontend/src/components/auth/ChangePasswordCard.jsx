import React, { useState } from 'react';
import { KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import { authService } from '@/services/authService';
import { describeAuthRequestError } from '@/services/authErrors';
import { validatePasswordChange } from '@/utils/passwordChange';

const EMPTY = { current: '', next: '', confirm: '' };

export default function ChangePasswordCard() {
  const [fields, setFields] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFields((prev) => ({ ...prev, [name]: value }));
    setError(null);
    setDone(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = validatePasswordChange(fields);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await authService.changePassword({ current_password: fields.current, new_password: fields.next });
      setFields(EMPTY);
      setDone(true);
    } catch (err) {
      setError(describeAuthRequestError(err, 'Could not change your password. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-card border border-brand-border shadow-card p-5 sm:p-6 space-y-4"
      aria-labelledby="change-password-heading"
      noValidate
    >
      <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
        <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
          <KeyRound className="w-4 h-4" />
        </div>
        <h2 id="change-password-heading" className="font-display font-bold text-base text-brand-text">
          Change password
        </h2>
      </div>

      <p className="text-xs text-slate-600">
        Other devices signed in to your account will be signed out. This one stays signed in.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Input
          label="Current password"
          name="current"
          type="password"
          autoComplete="current-password"
          value={fields.current}
          onChange={handleChange}
          id="change-password-current"
        />
        <Input
          label="New password"
          name="next"
          type="password"
          autoComplete="new-password"
          value={fields.next}
          onChange={handleChange}
          helperText="At least 8 characters"
          id="change-password-new"
        />
        <Input
          label="Confirm new password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          value={fields.confirm}
          onChange={handleChange}
          id="change-password-confirm"
        />
      </div>

      {error && (
        <p role="alert" className="text-xs text-brand-error flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-xs text-emerald-700 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Your password has been changed.
        </p>
      )}

      <div className="flex justify-end">
        <Button type="submit" variant="primary" size="md" isLoading={saving}>
          Update password
        </Button>
      </div>
    </form>
  );
}
