import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '@/services/api';
import Button from '@/components/common/Button';
import CodingPractice from './CodingPractice';
import VoiceResponse from './VoiceResponse';
import Alert from '@/components/common/Alert';

const base = '/placement-preparation/practice';
const panel = 'rounded-2xl border border-slate-200 bg-white p-5 space-y-3';
const input = 'block w-full rounded-lg border border-slate-300 bg-white p-2 mt-1 text-sm';
const modeLabels = { practice: 'Technical practice', aptitude: 'Aptitude', mock: 'Timed mock assessment', daily: 'Daily challenge' };
const interviewLabels = { technical: 'Technical interview', hr: 'HR interview', project: 'Project interview', resume: 'Resume interview', managerial: 'Managerial interview', coding: 'Coding prompts', communication: 'Communication practice' };

export default function PreparationHub() {
  const [plan, setPlan] = useState(null);
  const [role, setRole] = useState('');
  const [preferences, setPreferences] = useState({weekly_goal: 3, weekly_hours: 5, reminders: false, email_reminders: false});
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [minutes, setMinutes] = useState(15);
  const [attempt, setAttempt] = useState(null);
  const [feedback, setFeedback] = useState({});
  const [interview, setInterview] = useState(null);
  const [interviews, setInterviews] = useState([]);
  const [company, setCompany] = useState([]);
  const [drives, setDrives] = useState([]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState(null);

  const loadPlan = async () => {
    const { data } = await api.get(`${base}/plan`);
    setPlan(data);
    setRole(data.role || '');
    setPreferences({weekly_goal: 3, weekly_hours: 5, reminders: false, email_reminders: false, ...data.preferences});
  };
  useEffect(() => {
    loadPlan().catch(() => setError('Could not load your preparation plan. Try again.'));
    api.get(`${base}/drives`).then(({ data }) => setDrives(data)).catch(() => {});
    api.get(`${base}/companies`).then(({ data }) => setCompany(data)).catch(() => {});
    api.get(`${base}/interviews`).then(({ data }) => setInterviews(data)).catch(() => {});
  }, []);

  const run = async (operation) => {
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (err) { setError(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Unable to save. Please retry.'); }
    finally { setBusy(false); }
  };

  const submit = () => run(async () => {
    const { data } = await api.post(`${base}/attempts/${attempt.id}/submit`);
    setAttempt(data);
    await loadPlan();
  });

  useEffect(() => {
    if (!attempt?.expires_at || attempt.finished_at) { setRemaining(null); return; }
    const tick = () => setRemaining(Math.max(0, Math.ceil((Date.parse(attempt.expires_at) - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [attempt?.id, attempt?.expires_at, attempt?.finished_at]);

  useEffect(() => {
    if (remaining === 0 && attempt && !attempt.finished_at && !busy) submit();
  }, [remaining, attempt?.finished_at]);

  const start = (mode) => run(async () => {
    const { data } = await api.post(`${base}/attempts`, { mode, domain: mode === 'practice' ? topic || null : null, difficulty: difficulty || null, minutes });
    setAttempt(data);
    setFeedback({});
    setInterview(null);
  });

  const open = (id) => run(async () => {
    const { data } = await api.get(`${base}/attempts/${id}`);
    setAttempt(data); setFeedback({}); setInterview(null);
  });

  const selectAnswer = (item, answer) => run(async () => {
    const { data } = await api.post(`${base}/attempts/${attempt.id}/answer`, { item_id: item, answer });
    setAttempt(data);
    if (data.feedback) setFeedback((old) => ({ ...old, [item]: data.feedback }));
  });

  if (!plan) return <section className={panel}>{error ? <><Alert variant="danger">{error}</Alert><Button onClick={() => run(loadPlan)}>Retry</Button></> : <p>Loading your preparation plan…</p>}</section>;

  return (
    <div className="space-y-5">
      {error && <Alert variant="danger">{error}</Alert>}
      <section className={panel}>
        <h2 className="text-xl font-semibold text-slate-900">My preparation plan</h2>
        <p className="text-sm text-slate-600">Choose a target role to connect your preparation, Career Discovery and Skill Intelligence.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm flex-1 min-w-52">Target role
            <select className={input} value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">Select a role</option>{plan.roles.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <Button disabled={busy || !role || role === plan.role} onClick={() => run(async () => {
            await api.put(`${base}/role`, { role });
            setAttempt(null); setInterview(null); setTopic('');
            await loadPlan();
            setCompany((await api.get(`${base}/companies`)).data);
          })}>Confirm role</Button>
        </div>
        {plan.role && <>
          <p className="text-sm"><strong>Priorities for {plan.role}</strong></p>
          <div className="flex flex-wrap gap-2">{plan.skills.map((skill) => <span className="text-xs bg-slate-100 px-2.5 py-1 rounded" key={skill}>{skill}</span>)}</div>
          <Link className="text-sm text-blue-700 underline" to="/skill-intelligence">Review your skill gaps</Link>
          <div className="border-t pt-3 space-y-2">
            <h3 className="font-medium">Weekly goals</h3>
            <p className="text-sm text-slate-600">{plan.weekly_count} of {plan.weekly_goal} practice sessions completed in the past seven days · {plan.streak} day daily-challenge streak</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-sm">Practice sessions<input className={input} type="number" min="1" max="20" value={preferences.weekly_goal} onChange={(e) => setPreferences({ ...preferences, weekly_goal: Number(e.target.value) })} /></label>
              <label className="text-sm">Available study hours<input className={input} type="number" min="1" max="40" value={preferences.weekly_hours} onChange={(e) => setPreferences({ ...preferences, weekly_hours: Number(e.target.value) })} /></label>
            </div>
            <label className="text-sm flex gap-2"><input type="checkbox" checked={preferences.reminders} onChange={(e) => setPreferences({ ...preferences, reminders: e.target.checked })} /> Show in-app revision reminders</label>
            {plan.email_reminders_enabled && <label className="text-sm flex gap-2"><input type="checkbox" checked={preferences.email_reminders} onChange={(e) => setPreferences({ ...preferences, email_reminders: e.target.checked })} />Email me once per week if my preparation goal is incomplete.</label>}
            <Button variant="outline" size="sm" onClick={() => run(async () => {
              await api.put(`${base}/preferences`, { ...preferences, utc_offset_minutes: -new Date().getTimezoneOffset() });
              await loadPlan();
            })}>Save preferences</Button>
            {plan.preferences?.reminders && plan.weekly_count < plan.weekly_goal && <p className="text-sm text-blue-700">Your next practice session will help you reach your weekly goal.</p>}
          </div>
        </>}
      </section>
      {plan.role && <>
        {plan.enabled && <section className={panel}>
          <h2 className="font-semibold text-xl">Practice zones</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">Technical domain<select className={input} value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">All role topics</option>
              {plan.domains.filter((d) => d !== 'Aptitude').map((d) => <option key={d}>{d}</option>)}
            </select></label>
            <label className="text-sm">Difficulty<select className={input} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option value="">Mixed</option><option value="beginner">Foundation</option><option>intermediate</option><option>advanced</option></select></label>
            <label className="text-sm">Mock duration (minutes)<input className={input} type="number" min="1" max="60" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(modeLabels).map(([id, label]) => <Button key={id} disabled={busy} variant="outline" onClick={() => start(id)}>{id === 'daily' && plan.daily_completed ? 'Review daily challenge' : label}</Button>)}
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(interviewLabels).map(([id, label]) => <Button key={id} variant="outline" size="sm" disabled={busy} onClick={() => run(async () => {
              const { data } = await api.post(`${base}/interviews`, { interview_type: id });
              setInterview(data); setAttempt(null); setConsent(false);
            })}>{label}</Button>)}
          </div>
        </section>}
        {!plan.enabled && <p className="text-sm text-slate-600">New interactive practice is currently paused. The Study Library and your previous attempts are available.</p>}
        {attempt && <section className={panel} aria-label="Assessment">
          <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold text-lg">{modeLabels[attempt.mode]}</h2>
            {remaining != null && <span role="timer" className="font-mono text-sm">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} remaining</span>}
            <Button variant="ghost" size="sm" onClick={() => { setAttempt(null); run(loadPlan); }}>Close</Button>
          </div>
          {attempt.result ? <>
            <p className="text-lg font-semibold">{attempt.result.correct} / {attempt.result.total} correct ({attempt.result.accuracy}%)</p>
            <div className="space-y-3">{attempt.result.details.map((item) => <article className="border-t pt-3 text-sm" key={item.id}>
              <p className="font-medium">{item.question}</p>
              <p className={item.is_correct ? 'text-emerald-700' : 'text-amber-800'}>{item.is_correct ? 'Correct' : 'Review'} · Your answer: {item.answer || 'Skipped'} · Correct: {item.correct_option}</p>
              <p>{item.explanation}</p>
              <button type="button" className="text-xs text-blue-700 underline" onClick={() => {
                const note = window.prompt('Describe the possible error or unclear wording.');
                if (note?.trim()) run(async () => { await api.post(`${base}/attempts/${attempt.id}/report`, { item_id: item.id, note }); });
              }}>Report this question</button>
            </article>)}</div>
          </> : <>
            {attempt.questions.map((item) => <fieldset key={item.id} className="border-t pt-4 space-y-2">
              <legend className="font-semibold text-sm">{item.question}</legend>
              {[...item.options, { id: 'U', text: 'I don’t know yet' }].map((opt) => <label className="flex gap-2 items-start rounded-lg border p-3 text-sm" key={opt.id}>
                <input type="radio" name={item.id} checked={attempt.answers[item.id] === opt.id} disabled={busy || (attempt.mode !== 'mock' && !!attempt.answers[item.id]) || remaining === 0} onChange={() => selectAnswer(item.id, opt.id)} />{opt.text}
              </label>)}
              {feedback[item.id] && <p className="text-sm text-slate-600">{feedback[item.id].is_correct ? 'Correct.' : `Correct answer: ${feedback[item.id].correct_option}.`} {feedback[item.id].explanation}</p>}
            </fieldset>)}
            <Button disabled={busy} onClick={submit}>Submit assessment</Button>
          </>}
        </section>}
        {interview && <section className={panel}>
          <div className="flex items-center justify-between"><h2 className="font-semibold text-lg">{interviewLabels[interview.type]}</h2><Button variant="ghost" onClick={() => { setInterview(null); api.get(`${base}/interviews`).then(({ data }) => setInterviews(data)); }}>Close</Button></div>
          {interview.prompts.map((prompt, index) => <div key={index} className="block text-sm font-medium border-t pt-3"><label>{prompt.question}
            <p className="font-normal text-slate-500">{prompt.rubric}</p>
            <textarea rows={4} maxLength={2000} className={input} disabled={!!interview.finished_at} value={interview.responses[index] || ''} onChange={(e) => setInterview((old) => ({ ...old, responses: { ...old.responses, [index]: e.target.value } }))} onBlur={(e) => {
              if (!interview.finished_at) run(async () => { await api.post(`${base}/interviews/${interview.id}/response`, { index, response: e.target.value }); });
            }} />
          </label>
          {plan.voice_enabled && !interview.finished_at && <VoiceResponse key={`${interview.id}-${index}`} interviewId={interview.id}
            transcriptionEnabled={plan.ai_enabled} onTranscript={(transcript) => setInterview((old) => ({ ...old, responses: { ...old.responses, [index]: transcript } }))} />}
          </div>)}
          {interview.finished_at ? <div className="space-y-2">
            <p className="text-sm">{interview.feedback?.note}</p>
            {interview.feedback?.items?.map((item) => <div key={item.index} className="border-t pt-2 text-sm"><strong>Question {item.index + 1}</strong><p>{item.accuracy}</p><p>{item.clarity}</p><p>{item.depth}</p><p>{item.improvement}</p></div>)}
          </div> : <>
            {plan.ai_enabled && <label className="flex gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to send my written responses to the AI provider for optional feedback. Do not include identifying or confidential information.</label>}
            <Button disabled={busy} onClick={() => run(async () => {
              for (const [index, response] of Object.entries(interview.responses)) await api.post(`${base}/interviews/${interview.id}/response`, { index: Number(index), response });
              setInterview((await api.post(`${base}/interviews/${interview.id}/finish`, { ai_consent: consent })).data);
            })}>Finish and review</Button>
          </>}
        </section>}
        {plan.enabled && <CodingPractice />}
        <section className={panel}>
          <h2 className="font-semibold text-lg">Practice progress and readiness</h2>
          <p className="text-sm text-slate-600">Latest unique question evidence. Overall readiness is provisional and requires sufficient evidence across all dimensions.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(plan.readiness).map(([name, data]) => <div key={name} className="border rounded-lg p-3 text-sm capitalize"><p>{name}</p><p className="font-semibold text-lg">{data.score == null ? 'Not enough evidence' : `${data.score}% provisional`}</p><p>{data.items} questions · {data.coverage} topics</p></div>)}
          </div>
          <p className="font-semibold">Overall readiness: {plan.overall_readiness == null ? 'Not enough evidence' : `${plan.overall_readiness}% provisional`}</p>
          <p className="text-sm text-slate-500">Unassessed dimensions remain provisional until sufficient comparable evidence exists.</p>
          {plan.weak_topics?.length > 0 && <p className="text-sm"><strong>Revision priorities:</strong> {plan.weak_topics.join(', ')}</p>}
          <h3 className="font-medium">Recent attempts</h3>
          {plan.history.length === 0 && <p className="text-sm text-slate-500">Complete a practice assessment to see your progress.</p>}
          <div className="space-y-2">{plan.history.map((item) => <div key={item.id} className="flex flex-wrap justify-between items-center gap-2 border-t pt-2 text-sm"><div>{modeLabels[item.mode]} · {item.role}<p className="text-slate-500">{item.finished_at ? `${item.accuracy}% · ${new Date(item.finished_at).toLocaleDateString()}` : 'In progress'}</p></div><Button variant="outline" size="sm" onClick={() => open(item.id)}>{item.finished_at ? 'Review' : 'Resume'}</Button></div>)}</div>
          {interviews.length > 0 && <div><h3 className="font-medium">Interview history</h3>{interviews.map((item) => <button className="block text-blue-700 text-sm py-1" key={item.id} onClick={() => { setInterview(item); setAttempt(null); }}>{interviewLabels[item.type]} · {item.finished_at ? 'Review' : 'Resume'}</button>)}</div>}
        </section>
        <section className={panel}>
          <h2 className="font-semibold">Company preparation</h2>
          {!company.length && <p className="text-sm text-slate-500">No reviewed company tracks for this role yet.</p>}
          {company.map((track) => <article className="border-t pt-2 text-sm" key={track.company}><strong>{track.company}</strong><p>Unofficial practice · reviewed {track.reviewed_on} · source: {track.source}</p><ul className="list-disc pl-5">{track.checklist.map((item) => <li key={item}>{item}</li>)}</ul></article>)}
          <h3 className="font-semibold">Eligible campus drives</h3>
          {!drives.length && <p className="text-sm text-slate-500">No currently eligible campus drives. You can still use general preparation.</p>}
          {drives.map((drive) => <p className="text-sm" key={drive.id}>{drive.title || drive.role || drive.company_name || 'Campus drive'} — review posted requirements and prepare using your role plan. {drive.checklist?.length > 0 && <span className="block">{drive.checklist.join(" · ")}</span>}</p>)}
          <Link to="/campus-placements" className="text-sm text-blue-700 underline">View campus placements</Link>
        </section>
      </>}
    </div>
  );
}
