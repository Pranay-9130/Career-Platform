import React, { useEffect, useState } from 'react';
import api from '@/services/api';
import Button from '@/components/common/Button';
import Alert from '@/components/common/Alert';
import { apiError } from '@/utils/institutions';

const columns = ['full_name', 'roll_number', 'email', 'degree', 'branch', 'section', 'graduation_year'];

const KINDS = { new: 'new', changed: 'will be updated', unchanged: 'no change', review: 'linked student, not changed. Correct this record below' };

const historyText = ({ action, details = {} }) => action === 'import'
  ? `Import: ${details.new || 0} new, ${details.changed || 0} updated, ${details.unchanged || 0} unchanged, ${details.review || 0} left for review, ${details.linked || 0} linked`
  : `Record edited${details.reviewed_fields?.length ? ` (${details.reviewed_fields.join(', ').replaceAll('_', ' ')})` : ''}`;

// Row numbers and reasons only, so the report can be shared without student details.
const errorReport = (errors) => `data:text/csv;charset=utf-8,${encodeURIComponent(['row,problem', ...errors.map((e) => `${e.row},"${e.message.replaceAll('"', '""')}"`)].join('\n'))}`;

export default function RosterManager({ collegeId }) {
  const path = `/institutions/${collegeId}/roster`;
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [csv, setCsv] = useState('');
  const [xlsx, setXlsx] = useState('');
  const [preview, setPreview] = useState(null);
  const [history, setHistory] = useState([]);
  const [editing, setEditing] = useState(null);
  const [reviewReason, setReviewReason] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const [records, audit] = await Promise.all([
      api.get(path, { params: { q: query, offset } }),
      api.get(`${path}/history`),
    ]);
    setRows(records.data);
    setHistory(audit.data);
  };

  useEffect(() => {
    refresh().catch((err) => setError(apiError(err, 'Unable to complete roster operation.')));
  }, [collegeId, query, offset]);

  const run = async (operation) => {
    setBusy(true);
    setError('');
    setMessage('');
    try { await operation(); } catch (err) { setError(apiError(err, 'Unable to complete roster operation.')); }
    finally { setBusy(false); }
  };

  const importRoster = (confirm) => run(async () => {
    const { data } = await api.post(`${path}/import`, { csv_text: csv || null, xlsx_base64: xlsx || null, preview_token: confirm ? preview.preview_token : null });
    if (!confirm) setPreview(data);
    else {
      setMessage(`Import complete: ${data.counts.new} new, ${data.counts.changed} updated, ${data.counts.unchanged} unchanged, ${data.counts.review} linked records left for review, ${data.counts.linked} students linked.`);
      setPreview(null);
      setCsv('');
      setXlsx('');
      await refresh();
    }
  });

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <h2 className="text-lg font-semibold">Student management</h2>
      {error && <Alert variant="error">{error}</Alert>}
      {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
      <h3 className="font-semibold">Bulk student import</h3>
      <p className="text-sm text-slate-600">Use authorized student records with the email each student uses to sign in to AspirePath. Columns you leave out are not changed, and students missing from the file stay as they are. Upload a CSV or one-sheet Excel workbook using the template headings.</p>
      <a className="text-sm text-blue-700 underline" download="student-roster.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(columns.join(',') + '\n')}`}>Download CSV template</a>
      <input aria-label="Upload student roster spreadsheet" className="block max-w-full text-sm" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        setPreview(null);
        setCsv(''); setXlsx('');
        const excel = file.name.toLowerCase().endsWith('.xlsx');
        if (file.size > (excel ? 750000 : 500000)) { setError('Spreadsheet exceeds the upload limit.'); return; }
        if (excel) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          setXlsx(btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')));
        } else setCsv(await file.text());
      }} />
      <Button type="button" disabled={(!csv && !xlsx) || busy} onClick={() => importRoster(false)}>Preview import</Button>
      {preview && <div className="space-y-2">
        <p className="text-sm">{preview.changes.length} valid rows, {preview.errors.length} errors</p>
        <ul className="max-h-44 overflow-auto text-sm space-y-1">
          {preview.changes.map((row) => <li key={row.row}>Row {row.row}: {row.roll_number}, {KINDS[row.kind]}</li>)}
          {preview.errors.map((row, i) => <li key={`error-${i}`} className="text-red-700">Row {row.row}: {row.message}</li>)}
        </ul>
        {preview.errors.length > 0 && <a className="block text-sm text-blue-700 underline" download="roster-errors.csv" href={errorReport(preview.errors)}>Download error report</a>}
        <Button disabled={busy || preview.errors.length > 0} onClick={() => importRoster(true)}>Confirm authorized import</Button>
      </div>}
      <div className="border-t pt-4">
        <label className="block text-sm font-medium">Search by name, roll number or email
          <input className="block w-full rounded-lg border p-2 mt-1" value={query} onChange={(e) => { setQuery(e.target.value); setOffset(0); }} />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left"><thead><tr>{['Name', 'Roll', 'Email', 'Status', ''].map((name, i) => <th key={i} className="p-2">{name}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id} className="border-t">
            <td className="p-2">{row.full_name}</td><td className="p-2">{row.roll_number}</td><td className="p-2">{row.email}</td>
            <td className="p-2">{row.claimed ? 'Linked' : row.active ? 'Awaiting link' : 'Inactive'}</td>
            <td className="p-2"><button type="button" className="text-blue-700" onClick={() => { setEditing(row); setReviewReason(''); }}>Edit</button></td>
          </tr>)}</tbody>
        </table>
        {!rows.length && <p className="text-sm text-slate-500 py-3">No roster records found.</p>}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" disabled={offset === 0} onClick={() => setOffset(offset - 100)}>Previous</Button>
        <Button variant="outline" disabled={rows.length < 100} onClick={() => setOffset(offset + 100)}>Next</Button>
      </div>
      {editing && <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const payload = Object.fromEntries(columns.map((key) => [key, editing[key] || null]));
          await api.patch(`${path}/${editing.id}`, { ...payload, active: editing.active, review_reason: reviewReason || null });
          setEditing(null);
          await refresh();
        });
      }}>
        {columns.map((key) => <label key={key} className="text-sm capitalize">{key.replaceAll('_', ' ')}
          <input className="block w-full border rounded p-2" required={columns.indexOf(key) < 3} type={key === 'email' ? 'email' : key === 'graduation_year' ? 'number' : 'text'} value={editing[key] ?? ''} onChange={(e) => setEditing({ ...editing, [key]: e.target.value })} />
        </label>)}
        <label className="text-sm"><input type="checkbox" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} /> Active roster record</label>
        {editing.claimed && <label className="text-sm">Platform review reason<input className="block w-full border rounded p-2" value={reviewReason} onChange={(e) => setReviewReason(e.target.value)} /></label>}
        <p className="text-sm text-slate-600">Linked identity or academic changes require platform admin review. Identity changes may revoke membership until re-verification.</p>
        <Button type="submit" disabled={busy}>Save record</Button><Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
      </form>}
      <details><summary className="cursor-pointer font-medium">Import and edit history</summary>
        <ul className="mt-2 text-sm space-y-1">{history.map((event, i) => <li key={i}>{new Date(event.created_at).toLocaleString()}: {historyText(event)}</li>)}</ul>
      </details>
    </section>
  );
}
