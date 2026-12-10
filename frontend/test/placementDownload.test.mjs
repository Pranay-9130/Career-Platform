import test from 'node:test';
import assert from 'node:assert/strict';
import { api, clearApiCache, loadService } from './support/serviceHarness.mjs';

const { placementPrepService } = await loadService('placementPrepService.js');

function fakeDom() {
  const downloads = [];
  globalThis.document = {
    createElement: () => ({
      style: {},
      attrs: {},
      setAttribute(name, value) {
        this.attrs[name] = value;
      },
      click() {
        downloads.push({ name: this.attrs.download, href: this.href });
      },
      parentNode: null,
    }),
    body: { appendChild: () => {} },
  };
  window.URL = { createObjectURL: () => 'blob:pdf', revokeObjectURL: () => {} };
  globalThis.fetch = async () => {
    throw new Error('no substitute files should be fetched');
  };
  return downloads;
}

function failWith(status) {
  clearApiCache();
  api.defaults.adapter = async (config) => {
    const error = new Error(`Request failed with status code ${status}`);
    error.config = config;
    error.response = { status, data: new Blob(['{}'], { type: 'application/json' }), headers: {}, config };
    throw error;
  };
}

test('a successful download saves the server file', async () => {
  const downloads = fakeDom();
  clearApiCache();
  api.defaults.adapter = async (config) => ({
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
    data: new Blob(['%PDF-1.4 real guide'], { type: 'application/pdf' }),
  });
  assert.equal(await placementPrepService.downloadMaterial('m1', 'sql-guide.pdf'), true);
  assert.deepEqual(downloads.map((d) => d.name), ['sql-guide.pdf']);
});

for (const [status, message] of [
  [404, /no longer available/],
  [502, /temporarily unavailable/],
  [403, /Access denied/],
]) {
  test(`a ${status} reports an error and saves nothing`, async () => {
    const downloads = fakeDom();
    failWith(status);
    await assert.rejects(placementPrepService.downloadMaterial('m1', 'sql-guide.pdf', 'SQL Guide'), message);
    assert.deepEqual(downloads, []);
  });
}

test('a JSON error body is shown instead of being saved as a PDF', async () => {
  const downloads = fakeDom();
  clearApiCache();
  api.defaults.adapter = async (config) => ({
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
    data: new Blob([JSON.stringify({ detail: 'File missing on server.' })], { type: 'application/json' }),
  });
  await assert.rejects(placementPrepService.downloadMaterial('m1', 'sql-guide.pdf'), /File missing on server/);
  assert.deepEqual(downloads, []);
});
