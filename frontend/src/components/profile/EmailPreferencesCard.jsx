import React, { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { emailPreferencesService } from '@/services/adminToolsService';

export default function EmailPreferencesCard() {
  const [announcements, setAnnouncements] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    emailPreferencesService
      .get()
      .then((data) => setAnnouncements(Boolean(data?.announcements)))
      .catch(() => setError('Could not load your email settings.'));
  }, []);

  const toggle = async (next) => {
    setSaving(true);
    setError('');
    try {
      const data = await emailPreferencesService.update(next);
      setAnnouncements(Boolean(data?.announcements));
    } catch {
      setError('Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-card border border-brand-border shadow-card p-5 sm:p-6 space-y-3" aria-labelledby="email-prefs-heading">
      <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
        <div className="w-7 h-7 rounded-lg bg-blue-50 text-brand-primary flex items-center justify-center">
          <Mail className="w-4 h-4" />
        </div>
        <h2 id="email-prefs-heading" className="font-display font-bold text-base text-brand-text">Emails</h2>
      </div>
      <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-primary"
          checked={announcements === true}
          disabled={announcements === null || saving}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span>
          Announcements from AspirePath, like placement drives and new features.
          <span className="block text-xs text-slate-500">Account emails, like password resets, always arrive.</span>
        </span>
      </label>
      {error && <p role="alert" className="text-xs text-brand-error">{error}</p>}
    </section>
  );
}
