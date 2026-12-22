import React, { useEffect, useState } from 'react';
import api from '@/services/api';
import Button from '@/components/common/Button';
import VoiceResponse from './VoiceResponse';
import { INTERVIEW_LABELS, formatClock, questionOrder, resumeStep } from '@/utils/interviewPractice';

const base = '/placement-preparation/practice/interviews';
const input = 'block w-full rounded-lg border border-slate-300 bg-white p-2 mt-1 text-sm';

/** One question at a time, with a follow-up taken from the answer. Closing pauses; answers are saved. */
export default function InterviewPractice({ initial, plan, busy, run, onClose }) {
  const [interview, setInterview] = useState(initial);
  const [step, setStep] = useState(() => resumeStep(initial.prompts, initial.responses));
  const [consent, setConsent] = useState(false);
  const [left, setLeft] = useState((initial.minutes || 10) * 60);
  const finished = Boolean(interview.finished_at);
  const order = questionOrder(interview.prompts);
  const index = order[Math.min(step, order.length - 1)];
  const prompt = interview.prompts[index];
  const answer = interview.responses[index] || '';

  useEffect(() => {
    if (finished) return undefined;
    const timer = setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [finished]);

  const setAnswer = (text) => setInterview((old) => ({ ...old, responses: { ...old.responses, [index]: text } }));
  const save = async () => {
    if (!answer.trim()) return;
    await api.post(`${base}/${interview.id}/response`, { index, response: answer });
  };
  const next = () => run(async () => {
    await save();
    let current = interview;
    if (answer.trim() && prompt.follow_up_to == null) {
      const { data } = await api.post(`${base}/${interview.id}/follow-up`, { index, ai_consent: consent });
      current = { ...data, responses: { ...data.responses, ...interview.responses } };
      setInterview(current);
    }
    setStep(Math.min(step + 1, questionOrder(current.prompts).length - 1));
  });
  const finish = () => run(async () => {
    await save();
    setInterview((await api.post(`${base}/${interview.id}/finish`, { ai_consent: consent })).data);
  });

  if (finished) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3" aria-label="Interview review">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-lg">{INTERVIEW_LABELS[interview.type]} review</h2>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
        <p className="text-sm">{interview.feedback?.note}</p>
        {order.map((position, number) => {
          const item = interview.prompts[position];
          const review = interview.feedback?.items?.find((row) => row.index === position);
          return (
            <article key={position} className="border-t pt-3 text-sm space-y-1">
              <p className="font-medium">{number + 1}. {item.question}</p>
              <p className="whitespace-pre-wrap text-slate-700">{interview.responses[position] || 'Skipped'}</p>
              <p className="text-slate-500">{item.rubric}</p>
              {review && [['Accuracy', review.accuracy], ['Clarity', review.clarity], ['Depth', review.depth], ['Improve', review.improvement]]
                .map(([name, text]) => <p key={name}><strong>{name}:</strong> {text}</p>)}
            </article>
          );
        })}
      </section>
    );
  }

  const last = step >= order.length - 1;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4" aria-label="Interview practice">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-lg">{INTERVIEW_LABELS[interview.type]}</h2>
        <span role="timer" className="font-mono text-sm">{left ? `${formatClock(left)} left` : 'Time is up. Finish when you are ready.'}</span>
      </div>
      <p className="text-sm text-slate-500">
        Question {step + 1} of {order.length}{prompt.follow_up_to != null ? ', a follow-up to your last answer' : ''}
      </p>
      <label className="block text-sm font-medium">{prompt.question}
        <span className="block font-normal text-slate-500">{prompt.rubric}</span>
        <textarea rows={6} maxLength={2000} className={input} value={answer} onChange={(event) => setAnswer(event.target.value)} />
      </label>
      {prompt.structure && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">See a sample answer structure</summary>
          <ol className="list-decimal pl-5 mt-1 space-y-1">{prompt.structure.map((line) => <li key={line}>{line}</li>)}</ol>
        </details>
      )}
      {plan.voice_enabled && <VoiceResponse key={`${interview.id}-${index}`} interviewId={interview.id}
        transcriptionEnabled={plan.ai_enabled} onTranscript={setAnswer} />}
      {plan.ai_enabled && (
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          I agree to send my written answers to the AI provider for follow-up questions and feedback. Do not include private details.
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {step > 0 && <Button variant="outline" disabled={busy} onClick={() => run(async () => { await save(); setStep(step - 1); })}>Back</Button>}
        <Button disabled={busy || !answer.trim()} onClick={next}>{last && prompt.follow_up_to != null ? 'Save answer' : 'Save and continue'}</Button>
        {!last && <Button variant="outline" disabled={busy} onClick={() => setStep(step + 1)}>Skip</Button>}
        <Button variant="outline" disabled={busy} onClick={() => run(async () => { await save(); onClose(); })}>Pause</Button>
        <Button variant="outline" disabled={busy} onClick={finish}>Finish and review</Button>
      </div>
    </section>
  );
}
