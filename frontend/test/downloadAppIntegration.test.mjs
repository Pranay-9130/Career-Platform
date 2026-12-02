import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendRoot, '..');

test('PublicNavbar keeps clean navigation without /download-app clutter', () => {
  const navbarFile = path.join(frontendRoot, 'src', 'components', 'navbar', 'PublicNavbar.jsx');
  assert.ok(fs.existsSync(navbarFile), 'PublicNavbar.jsx must exist');
  const navContent = fs.readFileSync(navbarFile, 'utf8');
  assert.doesNotMatch(navContent, /\/download-app/, 'Navbar must not clutter with /download-app link');
});

test('App.jsx registers /download-app and /download redirect routes', () => {
  const appFile = path.join(frontendRoot, 'src', 'App.jsx');
  const content = fs.readFileSync(appFile, 'utf8');

  assert.match(content, /path="\/download-app"/, 'Must register /download-app route');
  assert.match(content, /path="\/download"/, 'Must register /download alias route');
  assert.match(content, /DownloadAppPage/, 'Must render DownloadAppPage component');
});

test('Backend download routes declare APK and app-info endpoints', () => {
  const downloadRouteFile = path.join(repoRoot, 'backend', 'app', 'api', 'routes', 'download.py');
  assert.ok(fs.existsSync(downloadRouteFile), 'backend download.py route must exist');

  const content = fs.readFileSync(downloadRouteFile, 'utf8');
  assert.match(content, /\/android-apk/, 'Must define /android-apk endpoint');
  assert.match(content, /\/app-info/, 'Must define /app-info endpoint');
  assert.match(content, /application\/vnd\.android\.package-archive/, 'Must serve APK MIME type');
});

test('Android application directory structure contains core files and navigation tabs', () => {
  const androidRoot = path.join(repoRoot, 'android');
  assert.ok(fs.existsSync(androidRoot), 'android/ directory must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'package.json')), 'android/package.json must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app.json')), 'android/app.json must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/(tabs)/index.tsx')), 'Home tab screen must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/(tabs)/jobs.tsx')), 'Jobs tab screen must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/(tabs)/projects.tsx')), 'Projects tab screen must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/(tabs)/applications.tsx')), 'Applications tab screen must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/(tabs)/profile.tsx')), 'Profile tab screen must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/tools/resume-builder.tsx')), 'Resume builder screen must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/tools/ats-analyzer.tsx')), 'ATS analyzer screen must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/tools/skill-intelligence.tsx')), 'Skill intelligence screen must exist');
  assert.ok(fs.existsSync(path.join(androidRoot, 'app/tools/placement-prep.tsx')), 'Placement prep screen must exist');
});

test('Release APK is hosted on GitHub Releases, not committed to the repo', () => {
  for (const dir of [path.join(frontendRoot, 'public', 'downloads'), path.join(repoRoot, 'backend', 'downloads')]) {
    const apks = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.apk')) : [];
    assert.deepEqual(apks, [], `${dir} must not contain committed APK files`);
  }
  const route = fs.readFileSync(path.join(repoRoot, 'backend', 'app', 'api', 'routes', 'download.py'), 'utf8');
  assert.match(route, /https:\/\/github\.com\/Pranay-9130\/Career-Platform\/releases\/download\/android-v1\.0\.0\/AspirePath\.apk/, 'Download route must redirect to the GitHub Release asset');
});

test('frontend/vercel.json redirects legacy APK paths to the GitHub Release', () => {
  const vercelFile = path.join(frontendRoot, 'vercel.json');
  assert.ok(fs.existsSync(vercelFile), 'vercel.json must exist');

  const content = JSON.parse(fs.readFileSync(vercelFile, 'utf8'));
  const apkRedirects = (content.redirects || []).filter((r) => r.source && r.source.endsWith('.apk'));
  assert.ok(apkRedirects.length >= 1, 'vercel.json must redirect /downloads/*.apk');
  for (const r of apkRedirects) {
    assert.equal(r.destination, 'https://github.com/Pranay-9130/Career-Platform/releases/download/android-v1.0.0/AspirePath.apk');
  }
});

test('DownloadAppPage.jsx implements stateful download and troubleshooting guidance', () => {
  const pageFile = path.join(frontendRoot, 'src', 'pages', 'public', 'DownloadAppPage.jsx');
  const content = fs.readFileSync(pageFile, 'utf8');

  assert.match(content, /handleDownload/, 'Must trigger download handler');
  assert.match(content, /downloadState/, 'Must reflect downloading state');
  assert.match(content, /Installation/, 'Must include installation instructions');
});

test('.gitignore keeps APK binaries out of the repo', () => {
  const gitignoreFile = path.join(repoRoot, '.gitignore');
  assert.ok(fs.existsSync(gitignoreFile), '.gitignore must exist');

  const content = fs.readFileSync(gitignoreFile, 'utf8');
  assert.match(content, /^\*\.apk\r?$/m, 'Must ignore *.apk');
  assert.doesNotMatch(content, /!.*\.apk/, 'Must not un-ignore APK files');
});
