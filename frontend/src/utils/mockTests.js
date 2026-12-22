/** Pure helpers for CR-06 mock tests. */

export function buildMockTestPayload(form, driveId = null) {
  const audience = driveId
    ? { kind: form.audience_kind || 'eligible' }
    : {
        kind: form.audience_kind || 'all',
        branches: (form.branches || '').split(',').map((v) => v.trim()).filter(Boolean),
        batches: (form.batches || '').split(',').map((v) => Number(v.trim())).filter((n) => Number.isFinite(n) && n > 0),
        sections: (form.sections || '').split(',').map((v) => v.trim()).filter(Boolean),
      };
  return {
    drive_id: driveId || null,
    title: (form.title || '').trim(),
    description: (form.description || '').trim(),
    instructions: (form.instructions || '').trim(),
    mode: form.mode || 'offline',
    duration_minutes: Number(form.duration_minutes || 60),
    venue_or_link: (form.venue_or_link || '').trim() || null,
    max_score: Number(form.max_score || 100),
    pass_score: form.pass_score !== '' && form.pass_score != null ? Number(form.pass_score) : null,
    accept_deadline: form.accept_deadline ? new Date(form.accept_deadline).toISOString() : null,
    audience,
  };
}

export function studentResultLabel(participant) {
  if (!participant) return 'Not accepted';
  if (participant.result_state !== 'published') return 'Result pending';
  if (participant.status === 'absent') return 'Absent';
  const pct = participant.percentage != null ? ` (${participant.percentage}%)` : '';
  return `${participant.score ?? 0} / ${participant.max_score}${pct}`;
}
