/** Pure helpers for the written interview practice, kept apart from the component so they can be tested. */

export const INTERVIEW_TYPES = [
  ['technical', 'Technical interview'], ['hr', 'HR interview'], ['project', 'Project interview'],
  ['resume', 'Resume interview'], ['managerial', 'Managerial interview'], ['coding', 'Coding discussion'],
  ['communication', 'Communication practice'], ['group_discussion', 'Group discussion'],
];
export const INTERVIEW_LABELS = Object.fromEntries(INTERVIEW_TYPES);
export const INTERVIEW_LENGTHS = [[10, '10 minutes, 3 questions'], [20, '20 minutes, 5 questions'], [30, '30 minutes, 7 questions']];

/** Question positions in the order they are asked: each follow-up comes right after its own question. */
export function questionOrder(prompts = []) {
  const planned = prompts.map((_, index) => index).filter((index) => prompts[index].follow_up_to == null);
  return planned.flatMap((index) => [
    index,
    ...prompts.map((_, other) => other).filter((other) => prompts[other].follow_up_to === index),
  ]);
}

/** Where to continue a paused interview: the first question without an answer, else the last one. */
export function resumeStep(prompts = [], responses = {}) {
  const order = questionOrder(prompts);
  const open = order.findIndex((index) => !(responses[index] || '').trim());
  return open === -1 ? Math.max(0, order.length - 1) : open;
}

export function formatClock(seconds) {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
