import React, { useEffect, useState } from 'react';
import api from '@/services/api';
import Button from '@/components/common/Button';
import Alert from '@/components/common/Alert';
import CompanyTracksAdmin from './CompanyTracksAdmin';
import QuestionEditor from './QuestionEditor';

const base = '/admin/placement-preparation/question-bank';
const input = 'block w-full rounded-lg border border-slate-300 p-2 mt-1';
const columns = ['item_id','domain','concept','difficulty','question','a','b','c','d','correct_option','explanation','source'];

export default function PreparationBankAdmin() {
  const [items, setItems] = useState([]);
  const [reports, setReports] = useState([]);
  const [versions, setVersions] = useState(null);
  const [lookupKey, setLookupKey] = useState('');
  const [offset, setOffset] = useState(0);
  const [csv, setCsv] = useState('');
  const [xlsx, setXlsx] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  const refresh = async () => setItems((await api.get(base, { params: { offset } })).data.items);
  useEffect(() => { refresh().catch(() => setError('Unable to load reviewed question bank.')); }, [offset]);
  const loadReports = async () => setReports((await api.get(`${base}/reports`)).data);
  const run = async (operation) => {
    setBusy(true); setError(''); setMessage('');
    try { await operation(); }
    catch (err) { setError(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Unable to save changes.'); }
    finally { setBusy(false); }
  };
  const importBank = (publish) => run(async () => {
    const { data } = await api.post(`${base}/import`, { csv_text: csv || null, xlsx_base64: xlsx || null, preview_token: publish ? preview.preview_token : null });
    if (publish) { setMessage(`Published ${data.published} reviewed question revisions.`); setPreview(null); setCsv(''); setXlsx(''); await refresh(); }
    else setPreview(data);
  });
  // One question goes through the same validation and versioning as a file.
  const saveOne = (values) => run(async () => {
    const cell = (value) => `"${String(value).trim().replaceAll('"', '""')}"`;
    const csv_text = `${columns.join(',')}\n${columns.map((name) => cell(values[name])).join(',')}`;
    const { data } = await api.post(`${base}/import`, { csv_text });
    if (data.errors.length) { setError(data.errors.map((row) => row.message).join(' ')); return; }
    await api.post(`${base}/import`, { csv_text, preview_token: data.preview_token });
    setEditing(null);
    setMessage(`Saved ${values.item_id}.`);
    await refresh();
  });
  return (
    <section className="rounded-xl border border-slate-200 p-5 bg-white space-y-4">
      <h2 className="text-lg font-semibold">Interactive preparation content</h2>
      {error && <Alert variant="danger">{error}</Alert>}
      {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
      <details open><summary className="font-semibold cursor-pointer">Reviewed question bank</summary>
        <p className="text-sm text-slate-600 my-2">Review answers and source material before publishing. Existing item IDs create new versions and historical attempts retain their original values.</p>
        <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(columns.join(',') + '\n')}`} download="question-bank.csv" className="text-blue-700 underline text-sm">Download CSV template</a>
        <input className="block max-w-full py-2 text-sm" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Upload reviewed question bank" onChange={async (e) => {
          const file = e.target.files?.[0]; if (!file) return;
          setPreview(null);
          setCsv(''); setXlsx('');
          const excel = file.name.toLowerCase().endsWith('.xlsx');
          if (file.size > (excel ? 750000 : 500000)) { setError('Spreadsheet exceeds the upload limit.'); return; }
          if (excel) {
            const bytes = new Uint8Array(await file.arrayBuffer());
            setXlsx(btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')));
          } else setCsv(await file.text());
        }} />
        <label className="text-sm block">Question CSV (optional edit)<textarea className={input} rows={4} value={csv} onChange={(e) => { setCsv(e.target.value); setXlsx(''); setPreview(null); }} /></label>
        <Button disabled={(!csv && !xlsx) || busy} onClick={() => importBank(false)}>Preview validation</Button>
        {preview && <div className="my-3 space-y-2 text-sm">
          <p>{preview.changes.length} valid rows, {preview.errors.length} errors</p>
          <ul className="max-h-44 overflow-auto">{preview.changes.map((row) => <li key={row.row}>Row {row.row}: {row.id} ({row.action})</li>)}{preview.errors.map((row, i) => <li className="text-red-700" key={i}>Row {row.row}: {row.message}</li>)}</ul>
          <Button disabled={busy || preview.errors.length > 0} onClick={() => importBank(true)}>Publish reviewed revisions</Button>
        </div>}
        {editing && <QuestionEditor key={editing.item_id} values={editing} busy={busy} onSave={saveOne} onCancel={() => setEditing(null)} />}
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-sm text-left"><thead><tr>{['Item', 'Domain', 'Question', 'Version', 'Actions'].map((name) => <th className="p-2" key={name}>{name}</th>)}</tr></thead>
            <tbody>{items.map((item) => <tr key={item.id} className="border-t"><td className="p-2">{item.id}</td><td className="p-2">{item.domain}</td><td className="p-2">{item.question}</td><td className="p-2">{item.version}</td><td className="p-2 flex gap-2">
              <button className="text-blue-700" onClick={() => {
                const [a, b, c, d] = item.options.map((option) => option.text);
                setEditing({ item_id: item.id, domain: item.domain, concept: item.concept, difficulty: item.difficulty, question: item.question,
                  a, b, c, d, correct_option: item.correct_option, explanation: item.explanation, source: item.source });
              }}>Edit</button>
              <button className="text-blue-700" onClick={() => run(async () => setVersions({ id: item.id, items: (await api.get(`${base}/versions/${item.id}`)).data }))}>Versions</button>
              <button className="text-red-700" disabled={busy} onClick={() => run(async () => {
                if (window.confirm('Archive this question from new attempts?')) { await api.post(`${base}/${item.id}/archive`); await refresh(); }
              })}>Archive</button>
            </td></tr>)}</tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2 items-end mt-3">
          <label className="text-sm">Find archived or published item by ID<input className={input} value={lookupKey} onChange={(e) => setLookupKey(e.target.value)} /></label>
          <Button variant="outline" disabled={busy || !lookupKey.trim()} onClick={() => run(async () => {
            const id = lookupKey.trim();
            const { data } = await api.get(`${base}/versions/${encodeURIComponent(id)}`);
            setVersions({ id, items: data });
          })}>View versions</Button>
        </div>
        {versions && <div className="border rounded p-3 space-y-2 text-sm"><p className="font-semibold">Versions for {versions.id}</p>
          {!versions.items.length && <p>No saved versions for this item ID.</p>}
          {versions.items.map((item) => <div key={item.version} className="flex justify-between items-center gap-2"><span>Version {item.version} · {item.published ? 'Published revision' : 'Archive'}</span>{item.published && <Button size="sm" variant="outline" onClick={() => run(async () => {
            await api.post(`${base}/${versions.id}/restore/${item.version}`); setVersions(null); await refresh();
          })}>Restore as new version</Button>}</div>)}
          <Button variant="ghost" onClick={() => setVersions(null)}>Close</Button></div>}
        <div className="flex gap-2"><Button variant="outline" disabled={!offset} onClick={() => setOffset(offset - 100)}>Previous</Button><Button variant="outline" disabled={items.length < 100} onClick={() => setOffset(offset + 100)}>Next</Button></div>
      </details>
      <details onToggle={(event) => { if (event.target.open) run(loadReports); }}>
        <summary className="font-semibold cursor-pointer">Question reports</summary>
        {!reports.length && <p className="text-sm text-slate-500">No open reports.</p>}
        {reports.map((report) => <div key={report.id} className="border-t py-2 text-sm"><p>{report.item_id} v{report.version}: {report.note}</p><button className="text-blue-700" onClick={() => run(async () => { await api.post(`${base}/reports/${report.id}/resolve`); await loadReports(); })}>Resolve report</button></div>)}
      </details>
      <CompanyTracksAdmin busy={busy} run={run} onMessage={setMessage} />
    </section>
  );
}
