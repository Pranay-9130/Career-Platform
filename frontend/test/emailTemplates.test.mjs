import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { previewTemplate, templateErrors, TEMPLATE_ACTIONS } from '../src/utils/emailTemplates.js';

test('preview fills only name and project', () => {
  assert.equal(previewTemplate('Hi {name}, {project} {x}'), 'Hi Asha, Smart Attendance App {x}');
});

test('template errors flag empty, long and multi-line fields', () => {
  const ok = Object.fromEntries(TEMPLATE_ACTIONS.map(({ id }) => [id, { subject: 'S {project}', intro: 'Hi {name}' }]));
  assert.deepEqual(templateErrors(ok), {});
  const bad = { ...ok, reject: { subject: 'a\nb', intro: '' }, approve: { subject: 'x'.repeat(151), intro: 'ok' } };
  assert.deepEqual(Object.keys(templateErrors(bad)).sort(), ['approve.subject', 'reject.intro', 'reject.subject']);
});

test('email page shows the template editor that saves through the API', () => {
  const panel = readFileSync(new URL('../src/components/admin/EmailTemplatesPanel.jsx', import.meta.url), 'utf8');
  assert.match(panel, /\/admin\/email-templates/);
  const page = readFileSync(new URL('../src/pages/admin/AdminEmailPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /<EmailTemplatesPanel/);
});
