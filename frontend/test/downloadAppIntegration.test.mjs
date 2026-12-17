import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(frontendRoot, '..');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

test('App.jsx registers /download-app and /download redirect routes', () => {
  const content = read(frontendRoot, 'src', 'App.jsx');
  assert.match(content, /path="\/download-app"/);
  assert.match(content, /path="\/download"/);
  assert.match(content, /DownloadAppPage/);
});

test('web app manifest is installable with square and maskable icons', () => {
  const manifest = JSON.parse(read(frontendRoot, 'public', 'site.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.scope, '/');
  for (const size of ['192x192', '512x512']) {
    assert.ok(manifest.icons.some((i) => i.sizes === size && i.purpose === 'any'), `any ${size}`);
    assert.ok(manifest.icons.some((i) => i.sizes === size && i.purpose === 'maskable'), `maskable ${size}`);
  }
  for (const icon of manifest.icons) {
    assert.ok(fs.existsSync(path.join(frontendRoot, 'public', icon.src)), `${icon.src} must exist`);
  }
});

test('service worker never caches pages or API, only the offline page', () => {
  const sw = read(frontendRoot, 'public', 'sw.js');
  assert.match(sw, /mode !== 'navigate'/);
  assert.match(sw, /fetch\(event\.request\)\.catch/);
  assert.doesNotMatch(sw, /\/api\//);
  assert.ok(fs.existsSync(path.join(frontendRoot, 'public', 'offline.html')));
});

test('main.jsx catches the install prompt at startup', () => {
  assert.match(read(frontendRoot, 'src', 'main.jsx'), /initInstallApp\(\)/);
});

test('install page uses the browser install prompt, not an APK', () => {
  const page = read(frontendRoot, 'src', 'pages', 'public', 'DownloadAppPage.jsx');
  assert.match(page, /useInstallApp/);
  assert.doesNotMatch(page, /\.apk/i);
});

test('old APK links go to the install page, nothing points to GitHub', () => {
  const config = JSON.parse(read(frontendRoot, 'vercel.json'));
  const apk = config.redirects.filter((r) => r.source.endsWith('.apk'));
  assert.ok(apk.length >= 1);
  for (const r of apk) assert.equal(r.destination, '/download-app');
  assert.doesNotMatch(read(repoRoot, 'backend', 'app', 'api', 'routes', 'download.py'), /github\.com/);
});

test('no APK files are kept in the repo', () => {
  for (const dir of [path.join(frontendRoot, 'public', 'downloads'), path.join(repoRoot, 'backend', 'downloads')]) {
    const apks = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.apk')) : [];
    assert.deepEqual(apks, []);
  }
  assert.match(read(repoRoot, '.gitignore'), /^\*\.apk\r?$/m);
});
