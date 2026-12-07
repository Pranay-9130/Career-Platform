import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PANEL_STEP,
  hasProjectSource,
  isProjectDetailsValid,
  shouldReplaceCoverWithScreenshot,
  submissionBlocker,
} from '../src/utils/projectSubmission.js';

const details = {
  title: 'Campus Connect',
  domain: 'Web Development',
  short_description: 'Finds study partners on campus.',
  tech_stack: ['React'],
};

test('the wizard has three steps and every panel belongs to one', () => {
  assert.deepEqual(Object.values(PANEL_STEP), [1, 1, 1, 2, 2, 3]);
});

test('step 1 needs a title, category, short description and one technology', () => {
  assert.equal(isProjectDetailsValid(details), true);
  assert.equal(isProjectDetailsValid({ ...details, title: 'ab' }), false);
  assert.equal(isProjectDetailsValid({ ...details, domain: '' }), false);
  assert.equal(isProjectDetailsValid({ ...details, short_description: '   ' }), false);
  assert.equal(isProjectDetailsValid({ ...details, tech_stack: [] }), false);
  // Problem statement and features are optional now.
  assert.equal(isProjectDetailsValid({ ...details, problem_statement: '', features: [] }), true);
});

test('step 2 needs a repository or a ZIP; a demo alone is not enough', () => {
  assert.equal(hasProjectSource({ github_url: 'https://github.com/a/b' }), true);
  assert.equal(hasProjectSource({ zip_storage_key: 'uploads/x.zip' }), true);
  assert.equal(hasProjectSource({ live_demo_url: 'https://demo.example.com' }), false);
  assert.equal(hasProjectSource({ github_url: '  ' }), false);
});

test('submission is blocked until details, source and ownership are all done', () => {
  const ready = { ...details, github_url: 'https://github.com/a/b', ownership_confirmed: true };
  assert.equal(submissionBlocker(ready), null);
  assert.match(submissionBlocker({ ...ready, title: '' }), /details/i);
  assert.match(submissionBlocker({ ...ready, github_url: '' }), /repository/i);
  assert.match(submissionBlocker({ ...ready, ownership_confirmed: false }), /permission/i);
  // No cover image or screenshots needed.
  assert.equal(submissionBlocker({ ...ready, cover_image_url: '', screenshots: [] }), null);
});

test('uploaded screenshots replace preset covers without overwriting custom or legacy covers', () => {
  const presetCoverUrls = new Set(['https://example.com/preset.jpg']);
  assert.equal(shouldReplaceCoverWithScreenshot('', presetCoverUrls), true);
  assert.equal(shouldReplaceCoverWithScreenshot('https://example.com/preset.jpg', presetCoverUrls), true);
  assert.equal(shouldReplaceCoverWithScreenshot('https://example.com/custom.jpg', presetCoverUrls), false);
  assert.equal(shouldReplaceCoverWithScreenshot('legacy-cover-key', presetCoverUrls), false);
});

test('validateFeatureInput prevents empty and duplicate features', async () => {
  const { validateFeatureInput } = await import('../src/utils/projectSubmission.js');

  // Empty or whitespace inputs are rejected
  assert.equal(validateFeatureInput('').isValid, false);
  assert.equal(validateFeatureInput('   ').isValid, false);
  assert.equal(validateFeatureInput(null).isValid, false);

  // Duplicates are rejected case-insensitively
  const existing = ['JWT authentication', 'Role-based access control'];
  assert.equal(validateFeatureInput('JWT authentication', existing).isValid, false);
  assert.equal(validateFeatureInput('jwt authentication', existing).isValid, false);
  assert.equal(validateFeatureInput('  Role-Based Access Control  ', existing).isValid, false);

  // Valid unique features are accepted and trimmed
  const result = validateFeatureInput('  OAuth2 social login  ', existing);
  assert.equal(result.isValid, true);
  assert.equal(result.feature, 'OAuth2 social login');
  assert.equal(result.error, null);
});
