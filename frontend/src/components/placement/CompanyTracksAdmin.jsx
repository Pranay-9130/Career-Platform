import React, { useState } from 'react';
import api from '@/services/api';
import Button from '@/components/common/Button';

const path = '/admin/placement-preparation/question-bank/companies';
const input = 'block w-full rounded-lg border border-slate-300 p-2 mt-1';
const empty = { company: '', role_name: '', source: '', reviewed_on: '', checklist: '' };
const FIELDS = [['company', 'Company'], ['role_name', 'Role name'], ['source', 'Source'], ['reviewed_on', 'Reviewed on']];

const toBody = (form, published = true) => ({
  company: form.company.trim(), role_name: form.role_name.trim(), source: form.source.trim(), reviewed_on: form.reviewed_on,
  checklist: (Array.isArray(form.checklist) ? form.checklist : form.checklist.split('\n')).map((line) => line.trim()).filter(Boolean),
  published,
});

/** Add, edit, archive and publish company preparation tracks. */
export default function CompanyTracksAdmin({ busy, run, onMessage }) {
  const [tracks, setTracks] = useState(null);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState(null);
  const load = async () => setTracks((await api.get(path)).data);

  const save = (event) => {
    event.preventDefault();
    run(async () => {
      if (editing) await api.put(`${path}/${editing.id}`, toBody(form, editing.published));
      else await api.post(path, toBody(form));
      setForm(empty);
      setEditing(null);
      await load();
      onMessage(editing ? 'Company track saved.' : 'Company track published.');
    });
  };

  return (
    <details onToggle={(event) => { if (event.target.open && tracks === null) run(load); }}>
      <summary className="font-semibold cursor-pointer">Company preparation tracks</summary>
      <div className="space-y-4 mt-3">
        {tracks?.length === 0 && <p className="text-sm text-slate-500">No company tracks yet. Add the first one below.</p>}
        {tracks?.map((track) => (
          <div key={track.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
            <span><strong>{track.company}</strong>, {track.role_name}. Reviewed {track.reviewed_on}{track.published ? '' : '. Archived'}</span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { setEditing(track); setForm({ ...track, checklist: track.checklist.join('\n') }); }}>Edit</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => run(async () => {
                await api.put(`${path}/${track.id}`, toBody(track, !track.published));
                await load();
              })}>{track.published ? 'Archive' : 'Publish again'}</Button>
            </span>
          </div>
        ))}
        <form className="space-y-2" onSubmit={save}>
          <h3 className="font-medium text-sm">{editing ? `Edit ${editing.company}` : 'Add a company track'}</h3>
          {FIELDS.map(([field, label]) => (
            <label key={field} className="block text-sm">{label}
              <input required className={input} type={field === 'reviewed_on' ? 'date' : 'text'} value={form[field]}
                onChange={(event) => setForm({ ...form, [field]: event.target.value })} />
            </label>
          ))}
          <label className="text-sm block">Checklist, one activity per line
            <textarea required rows={4} className={input} value={form.checklist} onChange={(event) => setForm({ ...form, checklist: event.target.value })} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>{editing ? 'Save track' : 'Publish track'}</Button>
            {editing && <Button variant="outline" onClick={() => { setEditing(null); setForm(empty); }}>Cancel</Button>}
          </div>
        </form>
      </div>
    </details>
  );
}
