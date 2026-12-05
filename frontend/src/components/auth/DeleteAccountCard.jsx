import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2, AlertCircle } from 'lucide-react';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import { authService } from '@/services/authService';
import { describeAuthRequestError } from '@/services/authErrors';
import { useAuth } from '@/context/AuthContext';
import {
  DELETE_CONFIRM_WORD,
  deleteAccountPayload,
  formatDeletionDate,
  markDeletionScheduled,
  validateDeleteAccount,
} from '@/utils/accountDeletion';

export default function DeleteAccountCard() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [useEmail, setUseEmail] = useState(false);
  const [secret, setSecret] = useState('');
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const reset = () => {
    setOpen(false);
    setUseEmail(false);
    setSecret('');
    setTyped('');
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = validateDeleteAccount({ useEmail, secret, typed });
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await authService.deleteAccount(deleteAccountPayload({ useEmail, secret }));
      markDeletionScheduled(formatDeletionDate(result.purge_after));
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(describeAuthRequestError(err, 'Could not delete your account. Please try again.'));
      setSaving(false);
    }
  };

  return (
    <section
      className="bg-white rounded-card border border-red-200 shadow-card p-5 sm:p-6 space-y-4"
      aria-labelledby="delete-account-heading"
    >
      <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
        <div className="w-7 h-7 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
          <Trash2 className="w-4 h-4" />
        </div>
        <h2 id="delete-account-heading" className="font-display font-bold text-base text-brand-text">
          Delete account
        </h2>
      </div>

      <div className="text-xs text-slate-600 space-y-1.5">
        <p>
          Your account is deleted 30 days after you ask. Sign in any time before then to cancel.
        </p>
        <p>
          We remove your profile, portfolio, resumes, skills, saved items and your own projects. Projects
          that list other contributors stay up for them, shown as by a deleted user. Your comments stay
          under the same name, and your job application history is kept without your notes.
        </p>
      </div>

      {!open ? (
        <div className="flex justify-end">
          <Button type="button" variant="destructive" size="md" onClick={() => setOpen(true)}>
            Delete my account
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {useEmail ? (
              <Input
                label="Account email"
                name="confirm_email"
                type="email"
                autoComplete="email"
                value={secret}
                onChange={(e) => { setSecret(e.target.value); setError(null); }}
                id="delete-account-email"
              />
            ) : (
              <Input
                label="Password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={secret}
                onChange={(e) => { setSecret(e.target.value); setError(null); }}
                id="delete-account-password"
              />
            )}
            <Input
              label={`Type ${DELETE_CONFIRM_WORD} to confirm`}
              name="confirm_word"
              autoComplete="off"
              value={typed}
              onChange={(e) => { setTyped(e.target.value); setError(null); }}
              id="delete-account-confirm"
            />
          </div>

          <button
            type="button"
            className="text-xs text-brand-primary hover:underline"
            onClick={() => { setUseEmail((v) => !v); setSecret(''); setError(null); }}
          >
            {useEmail ? 'Use my password instead' : 'I sign in with Google and have no password'}
          </button>

          {error && (
            <p role="alert" className="text-xs text-brand-error flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="md" onClick={reset} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" size="md" isLoading={saving}>
              Delete my account
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
