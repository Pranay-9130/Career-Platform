import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordRequests, loadService } from './support/serviceHarness.mjs';
import {
  downloadHref,
  errorMessage,
  formatPrice,
  listingPayload,
  listingStatusLabel,
  rupeesToPaise,
  validateListingDraft,
} from '../src/utils/marketplace.js';

const { marketplaceService } = await loadService('marketplaceService.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(root, 'src', ...p), 'utf-8');

const CONFIG = { min_price_paise: 1900, max_price_paise: 999900 };
const DRAFT = {
  projectId: 'p1',
  listingType: 'paid',
  price: '49',
  category: 'Web',
  license: 'MIT',
  setupInstructions: '  npm start  ',
  ownershipConfirmed: true,
};

test('prices show in rupees and free listings say Free', () => {
  assert.equal(formatPrice('free', null), 'Free');
  assert.equal(formatPrice('paid', 4900), 'Rs 49');
  assert.equal(formatPrice('paid', 4950), 'Rs 49.50');
  assert.equal(formatPrice('paid', 999900), 'Rs 9,999');
});

test('rupee input turns into whole paise or null', () => {
  assert.equal(rupeesToPaise('49'), 4900);
  assert.equal(rupeesToPaise(' 19.5 '), 1950);
  assert.equal(rupeesToPaise('19.999'), null);
  assert.equal(rupeesToPaise('-5'), null);
  assert.equal(rupeesToPaise('abc'), null);
  assert.equal(rupeesToPaise(''), null);
});

test('listing draft checks price limits and ownership', () => {
  assert.equal(validateListingDraft(DRAFT, CONFIG), null);
  assert.match(validateListingDraft({ ...DRAFT, price: '10' }, CONFIG), /lowest price is Rs 19/);
  assert.match(validateListingDraft({ ...DRAFT, price: '10000' }, CONFIG), /highest price/);
  assert.match(validateListingDraft({ ...DRAFT, price: 'ten' }, CONFIG), /rupees/);
  assert.match(validateListingDraft({ ...DRAFT, ownershipConfirmed: false }, CONFIG), /Confirm/);
  assert.match(validateListingDraft({ ...DRAFT, projectId: '' }, CONFIG), /project/);
  assert.equal(validateListingDraft({ ...DRAFT, listingType: 'free', price: '' }, CONFIG), null);
});

test('listing payload sends paise and drops the price for free listings', () => {
  assert.deepEqual(listingPayload(DRAFT), {
    listing_type: 'paid',
    price_paise: 4900,
    category: 'Web',
    license: 'MIT',
    setup_instructions: 'npm start',
    ownership_confirmed: true,
  });
  assert.equal(listingPayload({ ...DRAFT, listingType: 'free' }).price_paise, null);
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
  await marketplaceService.browse({ category: 'Web', listingType: 'free', q: ' bot ' });
  await marketplaceService.getListing('p1');
  await marketplaceService.getLibrary();
  await marketplaceService.getMyListings();
  await marketplaceService.saveListing('p1', { listing_type: 'free' });
  await marketplaceService.delist('p1');
  await marketplaceService.claim('p1');
  await marketplaceService.buy('p1');
  await marketplaceService.getDownloadLink('p1');
  await marketplaceService.getReviewQueue();
  await marketplaceService.review('l1', 'approve');
  await marketplaceService.updateAdminSettings({ min_price_paise: 2900 });
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.params || c.data]),
    [
      ['get', '/marketplace/settings', undefined],
      ['get', '/marketplace', { limit: 24, offset: 0, category: 'Web', listing_type: 'free', q: 'bot' }],
      ['get', '/marketplace/p1', undefined],
      ['get', '/marketplace/library', undefined],
      ['get', '/marketplace/listings/my', undefined],
      ['put', '/marketplace/listings/p1', { listing_type: 'free' }],
      ['delete', '/marketplace/listings/p1', undefined],
      ['post', '/marketplace/p1/claim', undefined],
      ['post', '/marketplace/p1/buy', undefined],
      ['post', '/marketplace/p1/download-link', undefined],
      ['get', '/admin/marketplace/queue', { status: 'in_review' }],
      ['post', '/admin/marketplace/l1/review', { action: 'approve', note: null }],
      ['put', '/admin/marketplace/settings', { min_price_paise: 2900 }],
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
