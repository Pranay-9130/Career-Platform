import React, { useState } from 'react';
import Button from '@/components/common/Button';

const input = 'block w-full rounded-lg border border-slate-300 p-2 mt-1';
const LEVELS = ['beginner', 'intermediate', 'advanced'];
const TEXT = [['question', 'Question'], ['a', 'Option A'], ['b', 'Option B'], ['c', 'Option C'], ['d', 'Option D'],
  ['explanation', 'Explanation'], ['concept', 'Concept'], ['domain', 'Subject'], ['source', 'Source']];

/** Edits one question. Saving publishes a new version; earlier attempts keep the old one. */
export default function QuestionEditor({ values, busy, onSave, onCancel }) {
  const [form, setForm] = useState(values);
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  return (
    <form className="rounded-lg border border-slate-300 p-4 space-y-2" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
      <h3 className="font-medium">Edit {form.item_id}</h3>
      {TEXT.map(([field, label]) => (
        <label key={field} className="block text-sm">{label}
          {field === 'question' || field === 'explanation'
            ? <textarea required rows={2} maxLength={2000} className={input} value={form[field]} onChange={set(field)} />
            : <input required maxLength={255} className={input} value={form[field]} onChange={set(field)} />}
        </label>
      ))}
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">Correct option
          <select className={input} value={form.correct_option} onChange={set('correct_option')}>{['A', 'B', 'C', 'D'].map((key) => <option key={key}>{key}</option>)}</select>
        </label>
        <label className="block text-sm">Difficulty
          <select className={input} value={form.difficulty} onChange={set('difficulty')}>{LEVELS.map((level) => <option key={level}>{level}</option>)}</select>
        </label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>Publish new version</Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
