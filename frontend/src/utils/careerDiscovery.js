const normalizeInterests = (list) =>
  Array.isArray(list) ? list.map((item) => String(item).trim()).filter(Boolean) : [];

export function interestsChanged(prevInterests, nextInterests) {
  const prev = normalizeInterests(prevInterests);
  const next = normalizeInterests(nextInterests);
  if (prev.length !== next.length) return true;
  return prev.some((item, idx) => item !== next[idx]);
}

export function shouldConfirmInterestReplacement({ status, hasSession, prevInterests, nextInterests }) {
  if (status !== 'assessment_ready' && !hasSession) {
    return false;
  }
  return interestsChanged(prevInterests, nextInterests);
}

export function isCurrentSessionResponse({ activeToken, requestToken, activeSessionId, responseSessionId }) {
  if (requestToken !== activeToken) {
    return false;
  }
  if (activeSessionId && responseSessionId && activeSessionId !== responseSessionId) {
    return false;
  }
  return true;
}

export function buildChangeInterestsConfirmationMessage(answeredCount = 0) {
  if (answeredCount > 0) {
    return `You have answered ${answeredCount} question(s) in this assessment. Changing your interests will archive this in-progress attempt and start a new assessment session. Your completed history and confirmed career will be preserved. Continue?`;
  }
  return 'Changing your interests will archive this in-progress assessment and start a new assessment session. Your completed history and confirmed career will be preserved. Continue?';
}

export function formatAssessmentCoverageNotice(response) {
  if (response?.coverage_notice) {
    return response.coverage_notice;
  }
  if (Array.isArray(response?.sparse_domains) && response.sparse_domains.length > 0) {
    return `Limited questions are currently available for ${response.sparse_domains.join(', ')}. A broader mix of related questions was included so you can still complete your assessment.`;
  }
  return null;
}
