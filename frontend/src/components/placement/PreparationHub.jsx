import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '@/services/api';
import Button from '@/components/common/Button';
import CodingPractice from './CodingPractice';
import InterviewPractice from './InterviewPractice';
import Alert from '@/components/common/Alert';
import { INTERVIEW_LABELS, INTERVIEW_LENGTHS, INTERVIEW_TYPES } from '@/utils/interviewPractice';

const base = '/placement-preparation/practice';
const panel = 'rounded-2xl border border-slate-200 bg-white p-5 space-y-3';
const input = 'block w-full rounded-lg border border-slate-300 bg-white p-2 mt-1 text-sm';
const modeLabels = { practice: 'Technical practice', aptitude: 'Aptitude', mock: 'Timed mock assessment', daily: 'Daily challenge' };
const zone = 'rounded-xl border border-slate-200 p-4 space-y-3';

export default function PreparationHub() {
  const [plan, setPlan] = useState(null);
  const [role, setRole] = useState('');
  const [preferences, setPreferences] = useState({weekly_goal: 3, weekly_hours: 5, reminders: false, email_reminders: false});
  const [domain, setDomain] = useState('');
  const [topic, setTopic] = useState('');
  const [section, setSection] = useState('');
  const [questions, setQuestions] = useState(10);
  const [mix, setMix] = useState([]);
  const [talk, setTalk] = useState({ interview_type: 'technical', level: 'beginner', minutes: 10 });
  const [difficulty, setDifficulty] = useState('');
  const [minutes, setMinutes] = useState(15);
  const [attempt, setAttempt] = useState(null);
  const [feedback, setFeedback] = useState({});
  const [interview, setInterview] = useState(null);
  const [interviews, setInterviews] = useState([]);
  const [extra, setExtra] = useState(null); // company tracks and drives, loaded when the section is opened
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
    api.get(`${base}/interviews`).then(({ data }) => setInterviews(data)).catch(() => {});
  }, []);

  const loadExtra = async () => {
    const [companies, drives] = await Promise.allSettled([api.get(`${base}/companies`), api.get(`${base}/drives`)]);
    setExtra({
      companies: companies.status === 'fulfilled' ? companies.value.data : [],
      // Admin accounts have no campus drives, which is not a loading problem.
      drives: drives.status === 'fulfilled' ? drives.value.data : [],
      failed: [companies, drives].some((result) => result.status === 'rejected' && result.reason?.response?.status !== 403),
    });
  };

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

  const start = (mode, options = {}) => run(async () => {
    const { data } = await api.post(`${base}/attempts`, { mode, difficulty: difficulty || null, ...options });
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

  if (!plan) return <section className={panel}>{error ? <><Alert variant="danger">{error}</Alert><Button onClick={() => run(loadPlan)}>Retry</Button></> : <p>Loading your preparation plan.</p>}</section>;

  const technicalDomains = plan.domains.filter((name) => name !== 'Aptitude');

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
            setAttempt(null); setInterview(null); setDomain(''); setTopic(''); setMix([]); setExtra(null);
            await loadPlan();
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
          <label className="text-sm block max-w-xs">Difficulty<select className={input} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option value="">Mixed</option><option value="beginner">Foundation</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
          <div className="grid gap-4 md:grid-cols-2">
            <div className={zone}>
              <h3 className="font-medium">Technical questions</h3>
              <label className="text-sm block">Subject<select className={input} value={domain} onChange={(e) => { setDomain(e.target.value); setTopic(''); }}><option value="">All subjects for my role</option>
                {technicalDomains.map((d) => <option key={d}>{d}</option>)}
              </select></label>
              {domain && <label className="text-sm block">Topic<select className={input} value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">All topics</option>
                {(plan.topics?.[domain] || []).map((t) => <option key={t.name} value={t.name}>{t.name} ({t.questions})</option>)}
              </select></label>}
              <Button size="sm" disabled={busy} onClick={() => start('practice', { domain: domain || null, topic: topic || null })}>Start technical practice</Button>
            </div>
            <div className={zone}>
              <h3 className="font-medium">Aptitude</h3>
              <label className="text-sm block">Section<select className={input} value={section} onChange={(e) => setSection(e.target.value)}><option value="">All sections</option>
                {(plan.topics?.Aptitude || []).map((t) => <option key={t.name} value={t.name}>{t.name} ({t.questions})</option>)}
              </select></label>
              <Button size="sm" disabled={busy} onClick={() => start('aptitude', { topic: section || null })}>Start aptitude practice</Button>
            </div>
            <div className={zone}>
              <h3 className="font-medium">Timed mock</h3>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm">Minutes<input className={input} type="number" min="1" max="60" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></label>
                <label className="text-sm">Questions<input className={input} type="number" min="5" max="30" value={questions} onChange={(e) => setQuestions(Number(e.target.value))} /></label>
              </div>
              <fieldset className="text-sm space-y-1"><legend>Subjects (none ticked means all)</legend>
                {plan.domains.map((d) => <label key={d} className="flex gap-2"><input type="checkbox" checked={mix.includes(d)} onChange={(e) => setMix(e.target.checked ? [...mix, d] : mix.filter((name) => name !== d))} />{d}</label>)}
              </fieldset>
              <Button size="sm" disabled={busy} onClick={() => start('mock', { minutes, questions, domains: mix })}>Start timed mock</Button>
            </div>
            <div className={zone}>
              <h3 className="font-medium">Interview practice</h3>
              <label className="text-sm block">Type<select className={input} value={talk.interview_type} onChange={(e) => setTalk({ ...talk, interview_type: e.target.value })}>
                {INTERVIEW_TYPES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm">Level<select className={input} value={talk.level} onChange={(e) => setTalk({ ...talk, level: e.target.value })}>
                  <option value="beginner">Foundation</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
                </select></label>
                <label className="text-sm">Length<select className={input} value={talk.minutes} onChange={(e) => setTalk({ ...talk, minutes: Number(e.target.value) })}>
                  {INTERVIEW_LENGTHS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select></label>
              </div>
              <Button size="sm" disabled={busy} onClick={() => run(async () => {
                setInterview((await api.post(`${base}/interviews`, talk)).data);
                setAttempt(null);
              })}>Start interview</Button>
            </div>
          </div>
          <Button disabled={busy} variant="outline" onClick={() => start('daily')}>{plan.daily_completed ? 'Review daily challenge' : 'Start daily challenge'}</Button>
        </section>}
        {!plan.enabled && <p className="text-sm text-slate-600">New interactive practice is currently paused. The Study Library and your previous attempts are available.</p>}
        {attempt && <section className={panel} aria-label="Assessment">
          <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold text-lg">{modeLabels[attempt.mode]}</h2>
            {remaining != null && <span role="timer" className="font-mono text-sm">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} remaining</span>}
            <Button variant="ghost" size="sm" onClick={() => { setAttempt(null); run(loadPlan); }}>Close</Button>
          </div>
          {attempt.result ? <>
            <p className="text-lg font-semibold">{attempt.result.correct} / {attempt.result.total} correct ({attempt.result.accuracy}%)</p>
            <ul className="text-sm">{Object.entries(attempt.result.topics || {}).map(([name, score]) => <li key={name}>{name}: {score.correct} of {score.total}</li>)}</ul>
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
                <input type="radio" className="mt-0.5 shrink-0" name={item.id} checked={attempt.answers[item.id] === opt.id} disabled={busy || (attempt.mode !== 'mock' && !!attempt.answers[item.id]) || remaining === 0} onChange={() => selectAnswer(item.id, opt.id)} />{opt.text}
              </label>)}
              {feedback[item.id] && <p className="text-sm text-slate-600">{feedback[item.id].is_correct ? 'Correct.' : `Correct answer: ${feedback[item.id].correct_option}.`} {feedback[item.id].explanation}</p>}
            </fieldset>)}
            <Button disabled={busy} onClick={submit}>Submit assessment</Button>
          </>}
        </section>}
        {interview && <InterviewPractice key={interview.id} initial={interview} plan={plan} busy={busy} run={run} onClose={() => {
          setInterview(null);
          run(async () => { setInterviews((await api.get(`${base}/interviews`)).data); await loadPlan(); });
        }} />}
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
          {plan.history.length === 0 && plan.enabled && <p className="text-sm text-slate-500">Complete a practice assessment to see your progress.</p>}
          <div className="space-y-2">{plan.history.map((item) => <div key={item.id} className="flex flex-wrap justify-between items-center gap-2 border-t pt-2 text-sm"><div>{modeLabels[item.mode]}{item.topic ? `: ${item.topic}` : ''} · {item.role}<p className="text-slate-500">{item.finished_at ? `${item.accuracy}% · ${new Date(item.finished_at).toLocaleDateString()}` : 'In progress'}</p></div><Button variant="outline" size="sm" onClick={() => open(item.id)}>{item.finished_at ? 'Review' : 'Resume'}</Button></div>)}</div>
          {interviews.length > 0 && <div><h3 className="font-medium">Interview history</h3>{interviews.map((item) => <button className="block text-blue-700 text-sm py-1" key={item.id} onClick={() => run(async () => { setInterview((await api.get(`${base}/interviews/${item.id}`)).data); setAttempt(null); })}>{INTERVIEW_LABELS[item.type]} · {item.finished_at ? 'Review' : 'Resume'}</button>)}</div>}
        </section>
        <details className={panel} onToggle={(event) => { if (event.target.open && extra === null) loadExtra(); }}>
          <summary className="font-semibold cursor-pointer">Company preparation and campus drives</summary>
          {extra === null ? <p className="text-sm text-slate-500">Loading company and drive preparation.</p> : <>
            {extra.failed && <div className="space-y-2"><Alert variant="danger">Could not load everything here.</Alert><Button size="sm" variant="outline" onClick={loadExtra}>Try again</Button></div>}
            <h3 className="font-medium">Company tracks</h3>
            {!extra.companies.length && <p className="text-sm text-slate-500">No reviewed company tracks for this role yet.</p>}
            {extra.companies.map((track) => <article className="border-t pt-2 text-sm" key={`${track.company}-${track.reviewed_on}`}><strong>{track.company}</strong><p>Unofficial practice, reviewed {track.reviewed_on}. Source: {track.source}</p><ul className="list-disc pl-5">{track.checklist.map((item) => <li key={item}>{item}</li>)}</ul></article>)}
            <h3 className="font-medium">Your eligible campus drives</h3>
            {!extra.drives.length && <p className="text-sm text-slate-500">No eligible campus drives right now. You can still use general preparation.</p>}
            {extra.drives.map((drive) => <article className="border-t pt-2 text-sm" key={drive.id}><strong>{drive.title}, {drive.company_name}</strong>
              <p className="text-slate-500">{drive.reviewed ? 'Checklist from your placement team' : 'Checklist made from the posted role and skills'}</p>
              <ul className="list-disc pl-5">{drive.checklist.map((item) => <li key={item}>{item}</li>)}</ul></article>)}
            <Link to="/campus-placements" className="text-sm text-blue-700 underline">View campus placements</Link>
          </>}
        </details>
      </>}
    </div>
  );
}
