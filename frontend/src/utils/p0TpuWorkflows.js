/** Pure helpers for CR-03 roster filters and CR-04 bulk acceptance queues. */

export function buildRosterFilterParams({ q, degree, branch, section, graduationYear, claimStatus, limit = 50, offset = 0 }) {
  const params = { limit, offset };
  if (q && q.trim()) params.q = q.trim();
  if (degree && degree.trim()) params.degree = degree.trim();
  if (branch && branch.trim()) params.branch = branch.trim();
  if (section && section.trim()) params.section = section.trim();
  if (graduationYear !== '' && graduationYear != null) params.graduation_year = Number(graduationYear);
  if (claimStatus) params.claim_status = claimStatus;
  return params;
}

export function buildBulkProfilePayload({ selectedIds, rows, action, attestation, reason }) {
  const byId = new Map((rows || []).map((r) => [r.user_id, r]));
  const items = Array.from(selectedIds || []).map((id) => ({
    user_id: id,
    expected_state: byId.get(id)?.state_token || null,
  }));
  return {
    action,
    attestation: action === 'approve' ? Boolean(attestation) : false,
    reason: action === 'approve' ? null : (reason || '').trim() || null,
    items,
  };
}

export function buildBulkMembershipPayload({ selectedIds, rows, action, attestation, reason }) {
  const byId = new Map((rows || []).map((r) => [r.id, r]));
  const items = Array.from(selectedIds || []).map((id) => ({
    membership_id: id,
    expected_state: byId.get(id)?.state_token || null,
  }));
  return {
    action,
    attestation: action === 'approve' ? Boolean(attestation) : false,
    reason: action === 'approve' ? null : (reason || '').trim() || null,
    items,
  };
}

export function formatBulkSummary(result) {
  if (!result) return '';
  const approved = result.approved?.length || 0;
  const skipped = result.skipped?.length || 0;
  const failed = result.failed?.length || 0;
  const conflicting = result.conflicting?.length || 0;
  return `Approved/updated: ${approved}, Skipped: ${skipped}, Conflicting: ${conflicting}, Failed: ${failed}`;
}
