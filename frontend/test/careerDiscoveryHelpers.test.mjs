import test from 'node:test';
import assert from 'node:assert/strict';
import {
  interestsChanged,
  shouldConfirmInterestReplacement,
  isCurrentSessionResponse,
  buildChangeInterestsConfirmationMessage,
  formatAssessmentCoverageNotice,
} from '../src/utils/careerDiscovery.js';

test('interestsChanged detects additions, removals, and priority order changes', () => {
  assert.equal(interestsChanged(['Frontend Development'], ['Frontend Development']), false);
  assert.equal(interestsChanged(['Frontend Development'], ['Machine Learning']), true);
  assert.equal(
    interestsChanged(['Frontend Development', 'Backend Development'], ['Backend Development', 'Frontend Development']),
    true
  );
  assert.equal(interestsChanged([], ['Not sure yet']), true);
});

test('shouldConfirmInterestReplacement only prompts when an unfinished session exists and interests changed', () => {
  assert.equal(
    shouldConfirmInterestReplacement({
      status: 'questionnaire_in_progress',
      hasSession: false,
      prevInterests: ['Frontend Development'],
      nextInterests: ['Machine Learning'],
    }),
    false
  );
  assert.equal(
    shouldConfirmInterestReplacement({
      status: 'assessment_ready',
      hasSession: true,
      prevInterests: ['Frontend Development'],
      nextInterests: ['Frontend Development'],
    }),
    false
  );
  assert.equal(
    shouldConfirmInterestReplacement({
      status: 'assessment_ready',
      hasSession: true,
      prevInterests: ['Frontend Development'],
      nextInterests: ['Machine Learning'],
    }),
    true
  );
});

test('isCurrentSessionResponse ignores late responses from superseded request tokens or sessions', () => {
  assert.equal(
    isCurrentSessionResponse({
      activeToken: 3,
      requestToken: 2,
      activeSessionId: 'sess-new',
      responseSessionId: 'sess-new',
    }),
    false
  );
  assert.equal(
    isCurrentSessionResponse({
      activeToken: 3,
      requestToken: 3,
      activeSessionId: 'sess-new',
      responseSessionId: 'sess-old',
    }),
    false
  );
  assert.equal(
    isCurrentSessionResponse({
      activeToken: 3,
      requestToken: 3,
      activeSessionId: 'sess-new',
      responseSessionId: 'sess-new',
    }),
    true
  );
});

test('buildChangeInterestsConfirmationMessage avoids em/en dashes and mentions archiving and preservation', () => {
  const msgWithAnswers = buildChangeInterestsConfirmationMessage(4);
  assert.match(msgWithAnswers, /4 question/);
  assert.match(msgWithAnswers, /archive/i);
  assert.match(msgWithAnswers, /preserved/i);
  assert.equal(/[—–]/.test(msgWithAnswers), false);

  const msgFresh = buildChangeInterestsConfirmationMessage(0);
  assert.match(msgFresh, /archive/i);
  assert.equal(/[—–]/.test(msgFresh), false);
});

test('formatAssessmentCoverageNotice surfaces sparse domain notice clearly', () => {
  assert.equal(formatAssessmentCoverageNotice({}), null);
  assert.equal(
    formatAssessmentCoverageNotice({ coverage_notice: 'Limited questions for Cybersecurity.' }),
    'Limited questions for Cybersecurity.'
  );
  assert.match(
    formatAssessmentCoverageNotice({ sparse_domains: ['Cybersecurity'] }),
    /Cybersecurity/
  );
});
