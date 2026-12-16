import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('admin dashboard shows a banner when an action or list load fails', () => {
  const page = read('src/pages/admin/AdminDashboardPage.jsx');
  assert.match(page, /const \[pageError, setPageError\] = useState\(''\)/);
  assert.match(page, /\{pageError && \(\s*<Alert variant="danger" onClose=\{\(\) => setPageError\(''\)\}/);
  for (const fallback of [
    'Could not load the admin numbers.',
    'Could not load the moderation queue.',
    'Could not load jobs.',
    'Could not load students.',
    'Could not load templates.',
    'Could not change the job status.',
    'Could not delete the job.',
    'Could not change the template status.',
    'Could not delete the template.',
    'Could not add the sample templates.',
    'Could not clear the templates.',
  ]) {
    assert.ok(page.includes(`showError(err, '${fallback}')`), fallback);
  }
  // No catch block is left that only logs.
  assert.doesNotMatch(page, /console\.error\([^)]*\);\s*\}/);
});

test('placement prep admin uses the page banner, not browser alerts', () => {
  const page = read('src/pages/admin/AdminPlacementPrepPage.jsx');
  assert.doesNotMatch(page, /\balert\(/);
  assert.match(page, /setError\(apiError\(err, 'Could not delete\. Try again\.'\)\)/);
  assert.match(page, /setEditError\(apiError\(err, 'Could not update the document\.'\)\)/);
  assert.match(page, /\{editError && <Alert variant="danger">\{editError\}<\/Alert>\}/);
  assert.match(page, /setError\(apiError\(err, 'Could not download the PDF\.'\)\)/);
  assert.match(page, /Could not load documents\. The list below may be incomplete\./);
  assert.match(page, /if \(loadProblem\) setError\(loadProblem\)/);
});
