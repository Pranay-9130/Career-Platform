import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordRequests, loadService } from './support/serviceHarness.mjs';
import {
  downloadHref,
  errorMessage,
  listingPayload,
  listingStatusLabel,
  validateListingDraft,
} from '../src/utils/marketplace.js';

const { marketplaceService } = await loadService('marketplaceService.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(root, 'src', ...p), 'utf-8');

const DRAFT = {
  projectId: 'p1',
  category: 'Web',
  license: 'MIT',
  setupInstructions: '  npm start  ',
  ownershipConfirmed: true,
};

test('listing draft checks project, category, license and ownership', () => {
  assert.equal(validateListingDraft(DRAFT), null);
  assert.match(validateListingDraft({ ...DRAFT, ownershipConfirmed: false }), /share it/);
  assert.match(validateListingDraft({ ...DRAFT, projectId: '' }), /project/);
  assert.match(validateListingDraft({ ...DRAFT, license: '' }), /license/);
});

test('listing payload never carries a price', () => {
  assert.deepEqual(listingPayload(DRAFT), {
    category: 'Web',
    license: 'MIT',
    setup_instructions: 'npm start',
    ownership_confirmed: true,
  });
});

test('marketplace pages show no prices or payments', () => {
  const files = [
    ['components', 'marketplace', 'ListingCard.jsx'], ['pages', 'student', 'MarketplacePage.jsx'],
    ['pages', 'student', 'MarketplaceDetailPage.jsx'], ['pages', 'student', 'MyListingsPage.jsx'],
    ['pages', 'student', 'LibraryPage.jsx'], ['pages', 'admin', 'AdminMarketplacePage.jsx'],
  ];
  for (const f of files) {
    const src = read(...f);
    assert.doesNotMatch(src, /price|paise|Paid|\bbuy\b|Rs |rupee/i, f.join('/'));
  }
  assert.match(read('pages', 'student', 'MarketplaceDetailPage.jsx'), /Get it free/);
});

test('download link uses the app API base', () => {
  assert.equal(downloadHref('/api/marketplace/download/abc', '/api'), '/api/marketplace/download/abc');
  assert.equal(
    downloadHref('/api/marketplace/download/abc', 'https://api.example.com/api/'),
    'https://api.example.com/api/marketplace/download/abc'
  );
});

test('status labels and server error text', () => {
  assert.equal(listingStatusLabel('in_review'), 'Waiting for review');
  assert.equal(listingStatusLabel('delisted'), 'Taken down');
  assert.equal(errorMessage({ response: { data: { detail: 'Too low' } } }, 'x'), 'Too low');
  assert.equal(errorMessage({ response: { data: { detail: [{ msg: 'bad' }] } } }, 'fallback'), 'fallback');
});

test('marketplace service hits the right endpoints', async () => {
  const calls = recordRequests(() => ({ items: [], total: 0 }));
  await marketplaceService.getSettings();
  await marketplaceService.browse({ category: 'Web', q: ' bot ' });
  await marketplaceService.getListing('p1');
  await marketplaceService.getLibrary();
  await marketplaceService.getMyListings();
  await marketplaceService.saveListing('p1', { category: 'Web' });
  await marketplaceService.delist('p1');
  await marketplaceService.claim('p1');
  await marketplaceService.getDownloadLink('p1');
  await marketplaceService.getReviewQueue();
  await marketplaceService.review('l1', 'approve');
  await marketplaceService.updateAdminSettings({ enabled: false });
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.params || c.data]),
    [
      ['get', '/marketplace/settings', undefined],
      ['get', '/marketplace', { limit: 24, offset: 0, category: 'Web', q: 'bot' }],
      ['get', '/marketplace/p1', undefined],
      ['get', '/marketplace/library', undefined],
      ['get', '/marketplace/listings/my', undefined],
      ['put', '/marketplace/listings/p1', { category: 'Web' }],
      ['delete', '/marketplace/listings/p1', undefined],
      ['post', '/marketplace/p1/claim', undefined],
      ['post', '/marketplace/p1/download-link', undefined],
      ['get', '/admin/marketplace/queue', { status: 'in_review' }],
      ['post', '/admin/marketplace/l1/review', { action: 'approve', note: null }],
      ['put', '/admin/marketplace/settings', { enabled: false }],
    ]
  );
});

test('marketplace pages are routed and linked', () => {
  const app = read('App.jsx');
  for (const route of ['"/marketplace"', '"/marketplace/my-listings"', '"/marketplace/:projectId"', '"/library"', '"marketplace"']) {
    assert.ok(app.includes(`path=${route}`), route);
  }
  // The fixed path must come before the :projectId one.
  assert.ok(app.indexOf('path="/marketplace/my-listings"') < app.indexOf('path="/marketplace/:projectId"'));
  assert.match(read('layouts', 'StudentLayout', 'index.jsx'), /path: '\/marketplace'/);
  assert.match(read('layouts', 'StudentLayout', 'index.jsx'), /path: '\/library'/);
  assert.match(read('layouts', 'AdminLayout', 'index.jsx'), /'\/admin\/marketplace'/);
});

test('navbar names marketplace pages instead of showing the project id', () => {
  const navbar = read('components', 'navbar', 'StudentNavbar.jsx');
  assert.match(navbar, /'\/marketplace\/my-listings': \{ label: 'My listings'/);
  assert.match(navbar, /startsWith\('\/marketplace\/'\)/);
});
