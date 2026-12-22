import React, { useEffect, useState } from 'react';
import Alert from '@/components/common/Alert';
import Badge from '@/components/common/Badge';
import Button from '@/components/common/Button';
import Input from '@/components/common/Input';
import Select from '@/components/common/Select';
import Textarea from '@/components/common/Textarea';
import { mockTestService } from '@/services/mockTestService';
import { apiError } from '@/utils/institutions';
import { buildMockTestPayload } from '@/utils/mockTests';

const EMPTY_FORM = {
  title: '', description: '', instructions: '', mode: 'offline', duration_minutes: '60',
  venue_or_link: '', max_score: '100', pass_score: '', accept_deadline: '',
  audience_kind: 'eligible', branches: '', batches: '', sections: '',
};

export default function DriveMockTestsPanel({ driveId = null }) {
  const [tests, setTests] = useState([]);
  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, audience_kind: driveId ? 'eligible' : 'all' }));
  const [showCreate, setShowCreate] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [rollFilter, setRollFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editing, setEditing] = useState(null);
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadTests = async () => {
    const data = await mockTestService.list(driveId ? { drive_id: driveId } : { standalone: true });
    setTests(data);
  };

  const loadParticipants = async (testId) => {
    const data = await mockTestService.participants(testId, {
      roll: rollFilter || undefined,
      status: statusFilter || undefined,
    });
    setParticipants(data);
  };

  useEffect(() => {
    loadTests().catch((err) => setError(apiError(err, 'Could not load mock tests.')));
  }, [driveId]);

  useEffect(() => {
    if (activeId) {
      loadParticipants(activeId).catch((err) => setError(apiError(err, 'Could not load participants.')));
    }
  }, [activeId, rollFilter, statusFilter]);

  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const createTest = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      await mockTestService.create(buildMockTestPayload(form, driveId));
      setForm({ ...EMPTY_FORM, audience_kind: driveId ? 'eligible' : 'all' });
      setShowCreate(false);
      setMessage('Mock test created as draft.');
      await loadTests();
    } catch (err) {
      setError(apiError(err, 'Could not create mock test.'));
    } finally { setBusy(false); }
  };

  const activeTest = tests.find((t) => t.id === activeId);

  return (
    <section className="rounded-xl border border-brand-border bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{driveId ? 'Drive mock tests' : 'Standalone mock tests'}</h2>
          <p className="text-sm text-slate-600">Create mock tests, track acceptances, record overall scores and written feedback, and publish results.</p>
        </div>
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>{showCreate ? 'Close form' : 'New mock test'}</Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      {showCreate && (
        <form onSubmit={createTest} className="rounded-lg border border-slate-200 p-4 space-y-3 bg-slate-50/50">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Test title" required value={form.title} onChange={setF('title')} placeholder="Campus Drive Preparation Mock Test" />
            <Select label="Delivery mode" value={form.mode} onChange={setF('mode')}>
              <option value="offline">Offline</option>
              <option value="external">External online</option>
            </Select>
            <Input label="Duration (minutes)" type="number" min="5" max="480" value={form.duration_minutes} onChange={setF('duration_minutes')} />
            <Input label="Maximum score" type="number" min="1" max="10000" value={form.max_score} onChange={setF('max_score')} />
            <Input label="Pass score (optional)" type="number" min="0" value={form.pass_score} onChange={setF('pass_score')} />
            <Input label="Acceptance deadline" type="datetime-local" value={form.accept_deadline} onChange={setF('accept_deadline')} />
            <Input label="Venue or test link" value={form.venue_or_link} onChange={setF('venue_or_link')} placeholder="Auditorium / https://..." />
            <Select label="Audience" value={form.audience_kind} onChange={setF('audience_kind')}>
              {driveId ? (
                <>
                  <option value="eligible">Eligible students</option>
                  <option value="registered">Registered students</option>
                </>
              ) : (
                <>
                  <option value="all">All linked students</option>
                  <option value="cohort">Filter by cohort</option>
                </>
              )}
            </Select>
          </div>
          {!driveId && form.audience_kind === 'cohort' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Branches" value={form.branches} onChange={setF('branches')} placeholder="CSE, ECE" />
              <Input label="Batches" value={form.batches} onChange={setF('batches')} placeholder="2026, 2027" />
              <Input label="Sections" value={form.sections} onChange={setF('sections')} placeholder="A, B" />
            </div>
          )}
          <Textarea label="Description" rows={2} value={form.description} onChange={setF('description')} />
          <Textarea label="Instructions" rows={2} value={form.instructions} onChange={setF('instructions')} />
          <Button type="submit" size="sm" isLoading={busy}>Create mock test</Button>
        </form>
      )}

      {tests.length === 0 ? (
        <p className="text-sm text-slate-500">No mock tests created yet.</p>
      ) : (
        <div className="space-y-2">
          {tests.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-900">{t.title}</span>
                  <Badge variant={t.status === 'published' ? 'success' : 'secondary'} size="sm">{t.status}</Badge>
                </div>
                <p className="text-xs text-slate-600">
                  Max {t.max_score} · Accepted {t.counts.accepted} · Attended {t.counts.attended} · Reviewed {t.counts.reviewed} · Published {t.counts.published}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {t.status === 'draft' && (
                  <Button size="sm" disabled={busy} onClick={async () => {
                    setBusy(true);
                    try { await mockTestService.publish(t.id); await loadTests(); setMessage('Mock test published.'); }
                    catch (err) { setError(apiError(err, 'Could not publish mock test.')); }
                    finally { setBusy(false); }
                  }}>Publish</Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setActiveId(activeId === t.id ? null : t.id)}>
                  {activeId === t.id ? 'Hide participants' : 'Participants & results'}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTest && (
        <div className="border-t pt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-slate-900">Participants: {activeTest.title}</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={async () => {
                setBusy(true);
                try {
                  const res = await mockTestService.publishAll(activeTest.id);
                  setMessage(`Published ${res.published} reviewed results.`);
                  await Promise.all([loadTests(), loadParticipants(activeTest.id)]);
                } catch (err) { setError(apiError(err, 'Could not publish results.')); }
                finally { setBusy(false); }
              }}>Publish All Reviewed</Button>
              <Button size="sm" variant="outline" onClick={async () => {
                const blob = await mockTestService.exportResults(activeTest.id);
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = 'mock-test-export.csv'; a.click();
                URL.revokeObjectURL(url);
              }}>Export CSV</Button>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Input label="Filter by roll number" value={rollFilter} onChange={(e) => setRollFilter(e.target.value)} placeholder="e.g. 21AU" />
            <Select label="Participation status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All statuses</option>
              <option value="accepted">Accepted</option>
              <option value="attended">Attended</option>
              <option value="absent">Absent</option>
            </Select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="p-2">Student</th><th className="p-2">Status</th><th className="p-2">Score</th><th className="p-2">Result</th><th className="p-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {participants.map((p) => (
                  <tr key={p.user_id}>
                    <td className="p-2"><span className="font-medium">{p.name}</span><p className="text-xs text-slate-500">{p.roll_number}</p></td>
                    <td className="p-2 capitalize">{p.status}</td>
                    <td className="p-2">{p.score != null ? `${p.score} / ${p.max_score}` : 'Not scored'}</td>
                    <td className="p-2 capitalize">{p.result_state}</td>
                    <td className="p-2"><button type="button" className="text-blue-700 text-xs font-medium" onClick={() => setEditing({ ...p, attendance: p.status === 'accepted' ? 'attended' : p.status, score: p.score ?? '', correction_reason: '' })}>Review</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {participants.length === 0 && <p className="text-sm text-slate-500 py-2">No accepted participants yet.</p>}
          </div>

          {editing && (
            <form className="rounded-lg border border-blue-200 bg-blue-50/30 p-4 space-y-3" onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true); setError('');
              try {
                await mockTestService.reviewParticipant(activeTest.id, editing.user_id, {
                  attendance: editing.attendance,
                  score: editing.attendance === 'absent' || editing.score === '' ? null : Number(editing.score),
                  review: editing.review || null,
                  feedback: editing.feedback || null,
                  weak_areas: editing.weak_areas || null,
                  improvements: editing.improvements || null,
                  publish: Boolean(editing._publish),
                  correction_reason: editing.correction_reason || null,
                });
                setEditing(null);
                setMessage('Participant review saved.');
                await Promise.all([loadTests(), loadParticipants(activeTest.id)]);
              } catch (err) { setError(apiError(err, 'Could not save review.')); }
              finally { setBusy(false); }
            }}>
              <p className="font-medium text-sm">{editing.name} ({editing.roll_number})</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label="Attendance" value={editing.attendance} onChange={(e) => setEditing({ ...editing, attendance: e.target.value })}>
                  <option value="attended">Attended</option>
                  <option value="absent">Absent</option>
                </Select>
                {editing.attendance !== 'absent' && (
                  <Input label={`Overall score (max ${activeTest.max_score})`} type="number" step="0.5" min="0" max={activeTest.max_score}
                    value={editing.score} onChange={(e) => setEditing({ ...editing, score: e.target.value })} />
                )}
              </div>
              <Textarea label="Faculty review" rows={2} value={editing.review || ''} onChange={(e) => setEditing({ ...editing, review: e.target.value })} />
              <Textarea label="Feedback" rows={2} value={editing.feedback || ''} onChange={(e) => setEditing({ ...editing, feedback: e.target.value })} />
              <Textarea label="Weak areas" rows={2} value={editing.weak_areas || ''} onChange={(e) => setEditing({ ...editing, weak_areas: e.target.value })} />
              <Textarea label="Areas to improve" rows={2} value={editing.improvements || ''} onChange={(e) => setEditing({ ...editing, improvements: e.target.value })} />
              {editing.result_state === 'published' && (
                <Input label="Correction reason (required for published results)" required value={editing.correction_reason} onChange={(e) => setEditing({ ...editing, correction_reason: e.target.value })} />
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" variant="outline" disabled={busy} onClick={() => setEditing({ ...editing, _publish: false })}>Save Draft</Button>
                <Button type="submit" size="sm" disabled={busy} onClick={() => setEditing({ ...editing, _publish: true })}>Publish Result</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
              </div>
            </form>
          )}

          <details className="rounded-lg border border-slate-200 p-3">
            <summary className="cursor-pointer text-sm font-medium">Bulk result CSV import</summary>
            <div className="mt-3 space-y-2">
              <p className="text-xs text-slate-600">Columns: roll_number, attendance, score, review, feedback, weak_areas, improvements</p>
              <textarea rows={4} className="w-full rounded-lg border p-2 text-xs font-mono" value={csvText} onChange={(e) => { setCsvText(e.target.value); setPreview(null); }}
                placeholder="roll_number,attendance,score,review,feedback,weak_areas,improvements" />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={!csvText.trim() || busy} onClick={async () => {
                  setBusy(true);
                  try { setPreview(await mockTestService.importResults(activeTest.id, { csv_text: csvText })); }
                  catch (err) { setError(apiError(err, 'Preview failed.')); }
                  finally { setBusy(false); }
                }}>Preview results</Button>
                {preview && preview.errors.length === 0 && (
                  <Button size="sm" disabled={busy} onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await mockTestService.importResults(activeTest.id, { csv_text: csvText, preview_token: preview.preview_token });
                      setMessage(`Imported ${res.updated} results.`); setPreview(null); setCsvText('');
                      await Promise.all([loadTests(), loadParticipants(activeTest.id)]);
                    } catch (err) { setError(apiError(err, 'Import failed.')); }
                    finally { setBusy(false); }
                  }}>Confirm import ({preview.valid.length})</Button>
                )}
              </div>
              {preview && preview.errors.length > 0 && (
                <ul className="text-xs text-red-700 space-y-0.5">{preview.errors.map((err, i) => <li key={i}>Row {err.row}: {err.message}</li>)}</ul>
              )}
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
