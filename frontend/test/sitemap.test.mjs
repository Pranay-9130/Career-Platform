import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { pagesSitemap, sitemapIndex } from '../scripts/prerender-seo.mjs';

const sitemap = pagesSitemap('2026-01-01');
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const locs = [...sitemap.matchAll(/<loc>https:\/\/aspirespath\.com([^<]*)<\/loc>/g)].map((m) => m[1] || '/');

// Routes inside the signed-in student and admin layouts start after this marker.
const protectedStart = app.indexOf('Student Workspace Routes');
assert.ok(protectedStart > 0, 'App.jsx layout marker moved; update this test');
const publicPart = app.slice(0, protectedStart);
const publicRoutes = [...publicPart.matchAll(/<Route\s+path="([^"]+)"\s+element=\{<(\w+)/g)]
  .filter(([, , element]) => element !== 'Navigate')
  .map(([, path]) => path);

function isPublicRoute(path) {
  return publicRoutes.some((route) => {
    const pattern = new RegExp(`^${route.replace(/:[^/]+/g, '[^/]+')}$`);
    return pattern.test(path);
  });
}

test('sitemap is well formed and has no duplicates', () => {
  assert.match(sitemap, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.equal(new Set(locs).size, locs.length);
  assert.ok(locs.length >= 15);
});

test('every sitemap page opens for a signed-out visitor', () => {
  const notPublic = locs.filter((loc) => !isPublicRoute(loc));
  assert.deepEqual(notPublic, []);
});

test('login-only tools and redirects are left out', () => {
  for (const path of ['/ats-analyzer', '/dashboard', '/features/career-discovery', '/features/resume-builder']) {
    assert.ok(!locs.includes(path), `${path} should not be listed`);
  }
});

test('sitemap index lists the page and project sitemaps on the primary domain', () => {
  const index = sitemapIndex('2026-01-01');
  assert.match(index, /<sitemapindex xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  assert.ok(index.includes('<loc>https://aspirespath.com/sitemap-pages.xml</loc>'));
  assert.ok(index.includes('<loc>https://aspirespath.com/sitemap-projects.xml</loc>'));
});
