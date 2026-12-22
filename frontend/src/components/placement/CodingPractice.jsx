import React, { useEffect, useState } from 'react';
import api from '@/services/api';
import Button from '@/components/common/Button';

const base = '/placement-preparation/coding';
const starters = {
  python: '# Read from standard input and print your answer.\n',
  javascript: '// Read using fs.readFileSync(0, "utf8") and print your answer.\n',
  java: 'public class Main {\n  public static void main(String[] args) {\n    // Read input and print the answer.\n  }\n}',
  c: '#include <stdio.h>\nint main(void) {\n  // Read input and print the answer.\n  return 0;\n}',
  cpp: '#include <iostream>\nint main() {\n  // Read input and print the answer.\n  return 0;\n}',
};

export default function CodingPractice() {
  const [catalog, setCatalog] = useState(null);
  const [exercise, setExercise] = useState('');
  const [language, setLanguage] = useState('python');
  const [code, setCode] = useState(starters.python);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = () => api.get(base).then(({ data }) => {
    setCatalog(data);
    setExercise((current) => current || data.exercises[0]?.id || '');
  });
  useEffect(() => { refresh().catch(() => {}); }, []);
  if (!catalog?.enabled) return null;
  const item = catalog.exercises.find((entry) => entry.id === exercise);
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
    <h2 className="text-lg font-semibold">Coding practice</h2>
    <p className="text-sm text-slate-600">Your solution runs in a separate restricted service. Use standard input and output. Avoid personal data.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Exercise<select value={exercise} onChange={(e) => { setExercise(e.target.value); setResult(null); }} className="block w-full rounded border p-2 mt-1">
        {catalog.exercises.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select></label>
      <label className="text-sm">Language<select value={language} onChange={(e) => { setLanguage(e.target.value); setCode(starters[e.target.value]); setResult(null); }} className="block w-full rounded border p-2 mt-1">
        {catalog.languages.map((name) => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    <p className="text-sm">{item?.description}</p>
    <div className="grid gap-2 sm:grid-cols-2">{item?.examples.map((example, index) => <div key={index} className="rounded-lg bg-slate-50 p-3 text-sm">
      <p>Example {index + 1}</p><pre className="whitespace-pre-wrap">Input: {example.stdin}Output: {example.expected}</pre>
    </div>)}</div>
    <label className="text-sm font-medium block">Solution<textarea spellCheck={false} maxLength={12000} rows={10} value={code} onChange={(e) => setCode(e.target.value)} className="block w-full mt-1 rounded-lg border p-3 font-mono text-sm" /></label>
    <Button disabled={busy || !exercise || !code.trim()} isLoading={busy} onClick={async () => {
      setBusy(true); setError(''); setResult(null);
      try { setResult((await api.post(`${base}/${exercise}/submit`, { language, code }, { timeout: 65000 })).data); await refresh(); }
      catch (err) { setError(err.response?.data?.detail || 'Execution unavailable. Try again later.'); }
      finally { setBusy(false); }
    }}>Run tests</Button>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {result && <div role="status" className="space-y-2 py-2"><p className="font-semibold">{result.passed} of {result.total} tests passed</p>
      {result.cases.map((test) => <p key={test.index} className="text-sm">Test {test.index} ({test.visible ? 'example' : 'hidden'}): {test.passed ? 'Passed' : test.status.replaceAll('_', ' ')}</p>)}
    </div>}
    <details><summary className="cursor-pointer text-sm font-medium">Recent coding submissions</summary>
      {catalog.history.map((row, i) => <p key={i} className="text-sm">{catalog.exercises.find((e) => e.id === row.exercise_id)?.title || row.exercise_id} · {row.language} · {row.passed}/{row.total}</p>)}
    </details>
  </section>;
}
