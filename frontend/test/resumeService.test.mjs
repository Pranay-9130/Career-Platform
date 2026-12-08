import test from 'node:test';
import assert from 'node:assert/strict';
import { api, recordRequests, loadService } from './support/serviceHarness.mjs';

const { resumeService, DEFAULT_EXCLUDED_TEMPLATE_IDS } = await loadService('resumeService.js');

test('getTemplates hides the built-in sample templates', async () => {
  recordRequests(() => [{ id: 'classic-tech' }, { id: 'uploaded-1' }, { id: 'template-2' }, { id: 'uploaded-2' }]);
  const templates = await resumeService.getTemplates();
  assert.deepEqual(templates.map((t) => t.id), ['uploaded-1', 'uploaded-2']);
  assert.ok(DEFAULT_EXCLUDED_TEMPLATE_IDS.has('classic-tech'));
});

test('getTemplates returns an empty list for a non-list body', async () => {
  recordRequests(() => ({ detail: 'oops' }));
  assert.deepEqual(await resumeService.getTemplates(), []);
});

test('seedFromProfile sends the template as a query parameter', async () => {
  const calls = recordRequests(() => ({ id: 'r1' }));
  await resumeService.seedFromProfile('uploaded-1');
  await resumeService.seedFromProfile();
  assert.equal(calls[0].url, '/resumes/seed-from-profile');
  assert.deepEqual(calls[0].params, { template_id: 'uploaded-1' });
  assert.deepEqual(calls[1].params, { template_id: 'classic-tech' });
});

test('resume CRUD hits the right endpoints', async () => {
  const calls = recordRequests(() => ({}));
  await resumeService.getResumes();
  await resumeService.getResume('r1');
  await resumeService.createResume({ title: 'Main' });
  await resumeService.updateResume('r1', { title: 'Main v2' });
  await resumeService.duplicateResume('r1');
  await resumeService.deleteResume('r1');
  await resumeService.analyzeAts({ resume_id: 'r1', job_description: 'Python' });
  assert.deepEqual(
    calls.map((c) => [c.method, c.url]),
    [
      ['get', '/resumes'],
      ['get', '/resumes/r1'],
      ['post', '/resumes'],
      ['put', '/resumes/r1'],
      ['post', '/resumes/r1/duplicate'],
      ['delete', '/resumes/r1'],
      ['post', '/resumes/analyze-ats'],
    ]
  );
});

test('previewPdf returns a PDF blob', async () => {
  recordRequests(() => 'pdf-bytes');
  const blob = await resumeService.previewPdf({ title: 'Main' });
  assert.equal(blob.type, 'application/pdf');
  assert.equal(await blob.text(), 'pdf-bytes');
});

test('exportPdf downloads with the server file name', async () => {
  const clicked = [];
  const previousDocument = globalThis.document;
  const previousUrl = window.URL;
  globalThis.document = {
    createElement: () => {
      const link = {
        attrs: {},
        setAttribute(name, value) {
          this.attrs[name] = value;
        },
        click() {
          clicked.push(this.attrs.download);
        },
        parentNode: { removeChild: () => {} },
      };
      return link;
    },
    body: { appendChild: () => {} },
  };
  window.URL = { createObjectURL: () => 'blob:1', revokeObjectURL: () => {} };
  try {
    api.defaults.adapter = async (config) => ({
      status: 200,
      statusText: 'OK',
      headers: { 'content-disposition': 'attachment; filename="Asha_ATS_Resume.pdf"' },
      config,
      data: 'pdf',
    });
    assert.equal(await resumeService.exportPdf('r1'), true);

    api.defaults.adapter = async (config) => ({ status: 200, statusText: 'OK', headers: {}, config, data: 'pdf' });
    await resumeService.exportPdf('r1', 'Fallback.pdf');

    assert.deepEqual(clicked, ['Asha_ATS_Resume.pdf', 'Fallback.pdf']);
  } finally {
    globalThis.document = previousDocument;
    window.URL = previousUrl;
  }
});
