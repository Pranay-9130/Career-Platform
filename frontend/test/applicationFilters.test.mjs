import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyApplicationUpdate,
  describeApplicationSaveError,
  isCancelledRequest,
  matchesApplicationFilter,
} from '../src/utils/applicationFilters.js';

const app = { id: 1, status: 'Applied', company_name: 'Acme Corp', position_title: 'Frontend Intern' };

test('filter matches status and company or title search', () => {
  assert.equal(matchesApplicationFilter(app, 'All', ''), true);
  assert.equal(matchesApplicationFilter(app, 'Applied', 'acme'), true);
  assert.equal(matchesApplicationFilter(app, 'Applied', 'INTERN'), true);
  assert.equal(matchesApplicationFilter(app, 'Offer', ''), false);
  assert.equal(matchesApplicationFilter(app, '', 'backend'), false);
  assert.equal(matchesApplicationFilter(null, 'All', ''), false);
});

test('an item moved out of the active filter leaves the list', () => {
  const list = [app, { ...app, id: 2 }];
  const moved = applyApplicationUpdate(list, { ...app, status: 'Interviewing' }, 'Applied', '');
  assert.deepEqual(moved.map((a) => a.id), [2]);

  const kept = applyApplicationUpdate(list, { ...app, status: 'Interviewing' }, 'All', '');
  assert.equal(kept[0].status, 'Interviewing');
  assert.equal(kept.length, 2);
});

test('cancelled requests are recognised', () => {
  assert.equal(isCancelledRequest({ code: 'ERR_CANCELED' }), true);
  assert.equal(isCancelledRequest({ name: 'AbortError' }), true);
  assert.equal(isCancelledRequest({ response: { status: 500 } }), false);
});

test('save errors produce a message for the modal', () => {
  assert.equal(
    describeApplicationSaveError({ response: { status: 400, data: { detail: 'Duplicate entry.' } } }),
    'Duplicate entry.',
  );
  assert.equal(
    describeApplicationSaveError({ response: { status: 422, data: { detail: [{ msg: 'Field required' }] } } }),
    'Field required',
  );
  assert.match(describeApplicationSaveError({ code: 'ERR_NETWORK' }), /Could not reach/);
  assert.match(describeApplicationSaveError({ response: { status: 500, data: {} } }), /Could not save/);
});
