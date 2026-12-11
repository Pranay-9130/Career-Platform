// Runs after `vite build`. For every public page in src/seo/pages.js it writes
// dist/<path>/index.html: the normal app shell with that page's title,
// description, canonical and social tags already in the HTML, so crawlers and
// link previews that do not run JavaScript still see the right metadata.
// It also writes the page sitemap and the sitemap index, and an app shell
// without a canonical tag that Vercel serves for every other route.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PAGE_SEO,
  SITE_URL,
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_ALT,
  absoluteUrl,
  formatTitle,
} from '../src/seo/pages.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const MANAGED_TAG = /\s*<(?:meta (?:name|property)="(?:description|robots|og:[^"]+|twitter:(?:title|description|image|image:alt))"[^>]*>|link rel="canonical"[^>]*>)/g;

// Remove the page-specific tags from the built index.html, keeping everything
// else (scripts, styles, icons, the site-wide JSON-LD).
export function stripPageTags(html) {
  return html.replace(MANAGED_TAG, '');
}

export function pageHead(pagePath, meta) {
  const title = formatTitle(meta.title);
  const url = absoluteUrl(pagePath);
  const tags = [
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:locale" content="en_IN" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="AspirePath" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:image" content="${DEFAULT_OG_IMAGE}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(DEFAULT_OG_IMAGE_ALT)}" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${DEFAULT_OG_IMAGE}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(DEFAULT_OG_IMAGE_ALT)}" />`,
  ];
  return { title, tags };
}

export function renderPage(shell, pagePath, meta) {
  const { title, tags } = pageHead(pagePath, meta);
  return stripPageTags(shell)
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>\n    ${tags.join('\n    ')}`);
}

// Shell for routes without their own file (project pages, profiles, 404s).
// No canonical or og:url, so a wrong one is never served before the app sets it.
export function renderAppShell(shell) {
  const home = PAGE_SEO['/'];
  return stripPageTags(shell).replace(
    /<title>[^<]*<\/title>/,
    `<title>${escapeHtml(home.title)}</title>\n    <meta name="description" content="${escapeHtml(home.description)}" />\n    <meta property="og:site_name" content="AspirePath" />\n    <meta property="og:image" content="${DEFAULT_OG_IMAGE}" />`,
  );
}

export function pagesSitemap(today) {
  const urls = Object.entries(PAGE_SEO).map(
    ([pagePath, meta]) =>
      `  <url>\n    <loc>${absoluteUrl(pagePath)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${meta.changefreq}</changefreq>\n    <priority>${meta.priority}</priority>\n  </url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function sitemapIndex(today) {
  const maps = ['sitemap-pages.xml', 'sitemap-projects.xml'].map(
    (name) => `  <sitemap>\n    <loc>${SITE_URL}/${name}</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${maps.join('\n')}\n</sitemapindex>\n`;
}

function main() {
  const dist = path.resolve(here, '..', 'dist');
  const shellPath = path.join(dist, 'index.html');
  if (!fs.existsSync(shellPath)) {
    throw new Error('dist/index.html not found. Run vite build first.');
  }
  const shell = fs.readFileSync(shellPath, 'utf8');
  const today = new Date().toISOString().slice(0, 10);

  fs.writeFileSync(path.join(dist, 'app-shell.html'), renderAppShell(shell));
  for (const [pagePath, meta] of Object.entries(PAGE_SEO)) {
    const file = pagePath === '/' ? shellPath : path.join(dist, ...pagePath.split('/').filter(Boolean), 'index.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, renderPage(shell, pagePath, meta));
  }
  fs.writeFileSync(path.join(dist, 'sitemap-pages.xml'), pagesSitemap(today));
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemapIndex(today));
  console.log(`prerender-seo: wrote ${Object.keys(PAGE_SEO).length} pages, app shell and sitemaps`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
