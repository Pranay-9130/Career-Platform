import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderPage, renderAppShell } from '../scripts/prerender-seo.mjs';
import { PAGE_SEO, NOINDEX_PAGES, formatTitle } from '../src/seo/pages.js';

const shell = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const vercel = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

const count = (html, pattern) => (html.match(pattern) || []).length;

test('every public page gets its own title, description and canonical', () => {
  for (const [path, meta] of Object.entries(PAGE_SEO)) {
    const html = renderPage(shell, path, meta);
    const url = path === '/' ? 'https://aspirespath.com' : `https://aspirespath.com${path}`;
    assert.equal(count(html, /<title>/g), 1, path);
    assert.equal(count(html, /<link rel="canonical"/g), 1, path);
    assert.equal(count(html, /<meta name="description"/g), 1, path);
    assert.equal(count(html, /<meta property="og:url"/g), 1, path);
    assert.ok(html.includes(`<link rel="canonical" href="${url}" />`), path);
    assert.ok(html.includes('<script type="module"'), `${path} keeps the app script`);
    assert.ok(html.includes('"@type": "Organization"'), `${path} keeps the site JSON-LD`);
  }
});

test('titles and descriptions fit search result lengths and are unique', () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const [path, meta] of Object.entries(PAGE_SEO)) {
    const title = formatTitle(meta.title);
    assert.ok(title.length <= 60, `${path} title is ${title.length} chars`);
    assert.ok(meta.description.length >= 110 && meta.description.length <= 160, `${path} description is ${meta.description.length} chars`);
    assert.ok(!/[\u2013\u2014]/.test(title + meta.description), `${path} uses a long dash`);
    titles.add(title);
    descriptions.add(meta.description);
  }
  assert.equal(titles.size, Object.keys(PAGE_SEO).length);
  assert.equal(descriptions.size, Object.keys(PAGE_SEO).length);
});

test('app shell has no canonical so other routes never inherit the home URL', () => {
  const html = renderAppShell(shell);
  assert.equal(count(html, /rel="canonical"/g), 0);
  assert.equal(count(html, /og:url/g), 0);
});

test('noindex pages are kept out of the sitemap list', () => {
  for (const path of Object.keys(NOINDEX_PAGES)) {
    assert.ok(!(path in PAGE_SEO), path);
  }
});

test('vercel serves the canonical-free shell for unknown routes and proxies the project sitemap', () => {
  const sources = vercel.rewrites.map((r) => r.source);
  assert.equal(vercel.rewrites.at(-1).destination, '/app-shell.html');
  assert.ok(sources.indexOf('/sitemap-projects.xml') < sources.indexOf('/(.*)'));
});
