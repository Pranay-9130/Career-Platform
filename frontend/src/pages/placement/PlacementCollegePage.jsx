import React, { useEffect, useState } from 'react';
import api from '@/services/api';
import RosterManager from '@/components/placement/RosterManager';
import { Copy } from 'lucide-react';
import Alert from '@/components/common/Alert';
import Button from '@/components/common/Button';
import { campusService } from '@/services/campusService';
import { apiError } from '@/utils/institutions';
import { formatDate } from '@/utils/campus';
import { PageHead, panel } from './shared';

const KIND_LABELS = { student: 'Students', faculty: 'Staff', shared: 'Students and staff' };

function CohortProgress({ collegeId }) {
  const [rows, setRows] = useState(null);
  const [topics, setTopics] = useState(null);
  const [error, setError] = useState('');
  return <details className={`${panel} p-5`} onToggle={(event) => {
    if (event.target.open) Promise.all([
      api.get(`/placement-preparation/practice/faculty/${collegeId}/progress`),
      api.get(`/placement-preparation/practice/faculty/${collegeId}/topics`),
    ]).then(([progress, detail]) => { setRows(progress.data); setTopics(detail.data.topics); })
      .catch(() => setError('Unable to load progress.'));
  }}>
    <summary className="font-semibold cursor-pointer">Preparation cohort progress</summary>
    {error && <p className="text-sm text-red-700">{error}</p>}
    {rows && !rows.length && <p className="text-sm text-slate-500">No completed practice attempts yet.</p>}
    {rows?.map((row) => <p key={row.mode} className="text-sm py-1">{row.mode}: {row.students} learners, {row.attempts} completed attempts</p>)}
    <h3 className="font-medium text-sm mt-3">Topic performance (last 30 days)</h3>
    {topics && !topics.length && <p className="text-xs text-slate-500">Topic results appear when at least three learners have answered.</p>}
    {topics?.map((topic) => <p key={topic.topic} className="text-sm py-1">{topic.topic}: {topic.accuracy}% observed accuracy · {topic.learners} learners · {topic.responses} unique responses</p>)}
  </details>;
}

function JoinSteps() {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/my-college`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className={`${panel} p-5`} aria-labelledby="join-heading">
      <h2 id="join-heading" className="text-sm font-semibold text-slate-900">How students join</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
        <li>They sign in to AspirePath and open My college.</li>
        <li>They enter their college email and roll number, then the code we email them.</li>
        <li>AspirePath approves the link, and the student fills the 8 step placement profile.</li>
        <li>You verify academic details from Students, and they see every drive they qualify for.</li>
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <code className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-800">{link}</code>
        <Button size="sm" variant="outline" leftIcon={Copy} onClick={copy}>{copied ? 'Copied' : 'Copy link'}</Button>
      </div>
    </section>
  );
}

export default function PlacementCollegePage() {
  const [colleges, setColleges] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    campusService.college().then(setColleges).catch((err) => setError(apiError(err, 'Could not load your college.')));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-12">
      <PageHead title="College and team" note="Your college's settings on AspirePath and the people in its placement cell." />
      {error && <Alert variant="error">{error}</Alert>}
      {!colleges && !error && <p className="text-sm text-slate-500">Loading...</p>}
      {(colleges || []).map((college) => (
        <div key={college.id} className="space-y-4">
          <section className={`${panel} p-5`} aria-label={college.name}>
            <h2 className="text-lg font-semibold text-slate-900">{college.name}</h2>
            <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-xs text-slate-500">Linked students</dt><dd className="text-xl font-semibold tabular-nums">{college.students}</dd></div>
              <div><dt className="text-xs text-slate-500">Waiting for approval</dt><dd className="text-xl font-semibold tabular-nums">{college.waiting_links}</dd></div>
              <div><dt className="text-xs text-slate-500">Grading scale</dt><dd className="font-medium">{college.grading_scale ? `Out of ${college.grading_scale}` : 'Not set'}</dd></div>
              <div><dt className="text-xs text-slate-500">Student links</dt><dd className="font-medium">{college.auto_link_enabled ? 'Approved on email check' : 'Each one checked by AspirePath'}</dd></div>
            </dl>
            {college.cgpa_rule && <p className="mt-3 text-sm text-slate-700">CGPA rule: {college.cgpa_rule}</p>}
            <div className="mt-4">
              <p className="text-xs text-slate-500">Official email domains</p>
              <ul className="mt-1 flex flex-wrap gap-2">
                {college.domains.map((d) => (
                  <li key={d.domain} className="rounded-full border border-brand-border px-3 py-1 text-xs text-slate-700">
                    {d.domain} <span className="text-slate-400">· {KIND_LABELS[d.kind] || d.kind}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-4 text-xs text-slate-500">To change the name, domains or grading scale, write to AspirePath support.</p>
          </section>

          {college.roster_enabled && <RosterManager collegeId={college.id} />}
          <CohortProgress collegeId={college.id} />
          <section className={`${panel} overflow-x-auto`} aria-labelledby={`team-${college.id}`}>
            <h2 id={`team-${college.id}`} className="px-5 pt-5 text-sm font-semibold text-slate-900">Placement team</h2>
            <table className="mt-2 w-full min-w-[520px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Name</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Designation</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">College email</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Since</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {college.team.map((member) => (
                  <tr key={member.email}>
                    <td className="px-5 py-2.5 font-medium text-slate-900">{member.name}{member.is_you && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}</td>
                    <td className="px-5 py-2.5">{member.designation}</td>
                    <td className="px-5 py-2.5">{member.email}</td>
                    <td className="px-5 py-2.5">{member.since ? formatDate(member.since) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-5 py-3 text-xs text-slate-500">
              Colleagues ask for staff access on My college with their college email. AspirePath checks each request.
            </p>
          </section>
        </div>
      ))}
      <JoinSteps />
    </div>
  );
}
