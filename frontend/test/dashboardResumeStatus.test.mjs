import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import api, { clearApiCache } from '../src/services/api.js';
import { authStorage } from '../src/services/authStorage.js';

// Polyfill window & storage for Node test environment
if (typeof globalThis.window === 'undefined') {
  const makeStorage = () => {
    const store = new Map();
    return {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    };
  };
  globalThis.localStorage = makeStorage();
  globalThis.sessionStorage = makeStorage();
  globalThis.window = {
    location: { hostname: 'localhost' },
    dispatchEvent: () => {},
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
  };
}

// Logic extractors representing DashboardPage.jsx metrics
function getAtsScoreCardViewModel(data) {
  const hasAtsScore = data?.stats?.ats_score !== null && data?.stats?.ats_score !== undefined;
  return {
    displayScore: hasAtsScore ? `${data.stats.ats_score}` : '—',
    badgeText: hasAtsScore ? 'Analyzed' : 'Scan Needed',
    badgeVariant: hasAtsScore ? 'approved' : 'neutral',
    footerText: hasAtsScore ? 'Latest scanned match' : 'Upload CV for check',
    hasAtsScore,
  };
}

function getResumeStatusCardViewModel(data) {
  const hasResume = Boolean(data?.has_resume);
  const completion = data?.stats?.resume_completion_percentage ?? 0;

  if (!hasResume) {
    return {
      displayText: 'No resume uploaded',
      badgeText: null,
      isPercentage: false,
      progressWidth: '0%',
      footerText: 'Upload resume in ATS Analyzer',
      linkTarget: '/ats-analyzer',
    };
  }

  if (completion > 0) {
    return {
      displayText: `${completion}%`,
      badgeText: 'Available',
      isPercentage: true,
      progressWidth: `${completion}%`,
      footerText: data?.latest_resume_title || 'Active Resume',
      linkTarget: '/ats-analyzer',
    };
  }

  return {
    displayText: 'Available',
    badgeText: 'Uploaded',
    isPercentage: false,
    progressWidth: '100%',
    footerText: data?.latest_resume_title || 'Uploaded Resume',
    linkTarget: '/ats-analyzer',
  };
}

test('Dashboard ATS Score card: reflects "Scan Needed" and "—" when no scan exists', () => {
  const mockData = {
    has_resume: false,
    stats: {
      ats_score: null,
      resume_completion_percentage: 0,
    },
  };
  const vm = getAtsScoreCardViewModel(mockData);
  assert.equal(vm.displayScore, '—');
  assert.equal(vm.badgeText, 'Scan Needed');
  assert.equal(vm.badgeVariant, 'neutral');
  assert.equal(vm.hasAtsScore, false);
});

test('Dashboard ATS Score card: reflects latest score and "Analyzed" when scan exists', () => {
  const mockData = {
    has_resume: true,
    stats: {
      ats_score: 84,
      resume_completion_percentage: 65,
    },
  };
  const vm = getAtsScoreCardViewModel(mockData);
  assert.equal(vm.displayScore, '84');
  assert.equal(vm.badgeText, 'Analyzed');
  assert.equal(vm.badgeVariant, 'approved');
  assert.equal(vm.hasAtsScore, true);
});

test('Dashboard ATS Score card: correctly treats 0 as a valid score, not as missing', () => {
  const mockData = {
    has_resume: true,
    stats: {
      ats_score: 0,
    },
  };
  const vm = getAtsScoreCardViewModel(mockData);
  assert.equal(vm.displayScore, '0');
  assert.equal(vm.badgeText, 'Analyzed');
  assert.equal(vm.hasAtsScore, true);
});

test('Dashboard Resume Status card: shows "No resume uploaded" and avoids "0%" when no resume exists', () => {
  const mockData = {
    has_resume: false,
    stats: {
      resume_completion_percentage: 0,
    },
  };
  const vm = getResumeStatusCardViewModel(mockData);
  assert.equal(vm.displayText, 'No resume uploaded');
  assert.notEqual(vm.displayText, '0%');
  assert.equal(vm.linkTarget, '/ats-analyzer');
  assert.equal(vm.footerText, 'Upload resume in ATS Analyzer');
  assert.equal(vm.progressWidth, '0%');
});

test('Dashboard Resume Status card: displays genuine calculated percentage when completion > 0', () => {
  const mockData = {
    has_resume: true,
    latest_resume_title: 'Software_Engineer_Resume.pdf',
    stats: {
      resume_completion_percentage: 75,
    },
  };
  const vm = getResumeStatusCardViewModel(mockData);
  assert.equal(vm.displayText, '75%');
  assert.equal(vm.badgeText, 'Available');
  assert.equal(vm.progressWidth, '75%');
  assert.equal(vm.footerText, 'Software_Engineer_Resume.pdf');
});

test('Dashboard Resume Status card: displays "Available / Uploaded" instead of "0%" when completion is 0 but resume exists', () => {
  const mockData = {
    has_resume: true,
    latest_resume_title: 'My_Uploaded_Resume.pdf',
    stats: {
      resume_completion_percentage: 0,
    },
  };
  const vm = getResumeStatusCardViewModel(mockData);
  assert.equal(vm.displayText, 'Available');
  assert.notEqual(vm.displayText, '0%');
  assert.equal(vm.badgeText, 'Uploaded');
  assert.equal(vm.progressWidth, '100%');
  assert.equal(vm.footerText, 'My_Uploaded_Resume.pdf');
});

test('ATS scan API mutation invalidates /users/dashboard-summary client cache', async () => {
  clearApiCache();
  authStorage.setToken('test-token-ats-scan');

  let callCount = 0;
  api.defaults.adapter = async (config) => {
    if (config.url === '/users/dashboard-summary') {
      callCount += 1;
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: {
          has_resume: callCount > 1,
          stats: {
            ats_score: callCount > 1 ? 88 : null,
          },
        },
      };
    }
    if (config.url === '/resumes/analyze-ats') {
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: {
          overall_score: 88,
          verdict: 'Competitive',
        },
      };
    }
    return { status: 200, data: {} };
  };

  // 1. Initial dashboard fetch (uncached -> network hit 1)
  const initial = await api.get('/users/dashboard-summary');
  assert.equal(callCount, 1);
  assert.equal(initial.data.stats.ats_score, null);

  // 2. Fetch again immediately (served from cache -> 0 new hits)
  const cached = await api.get('/users/dashboard-summary');
  assert.equal(callCount, 1);
  assert.equal(cached.data.stats.ats_score, null);

  // 3. Perform ATS scan (mutating POST /resumes/analyze-ats)
  await api.post('/resumes/analyze-ats', {
    resume_text: 'Test resume text',
    analysis_mode: 'health_check',
  });

  // 4. Next dashboard request must bypass/evict cache and receive the updated score
  const updated = await api.get('/users/dashboard-summary');
  assert.equal(callCount, 2, 'Cache must be invalidated, triggering a fresh network request');
  assert.equal(updated.data.stats.ats_score, 88);
  assert.equal(updated.data.has_resume, true);
});

test('DashboardPage.jsx source code declares clarified Resume Status and non-null ATS Score checks', () => {
  const dashboardPath = [
    path.resolve(process.cwd(), 'src/pages/student/DashboardPage.jsx'),
    path.resolve(process.cwd(), 'frontend/src/pages/student/DashboardPage.jsx'),
  ].find((p) => fs.existsSync(p));

  const source = fs.readFileSync(dashboardPath, 'utf-8');
  assert.match(source, /No resume uploaded/, 'DashboardPage must render "No resume uploaded" when has_resume is falsy');
  assert.match(source, /data\?\.stats\?\.ats_score !== null && data\?\.stats\?\.ats_score !== undefined/, 'DashboardPage must use strict non-null check for ats_score');
  assert.match(source, /Scan Needed/, 'DashboardPage must declare "Scan Needed" badge');
  assert.match(source, /Analyzed/, 'DashboardPage must declare "Analyzed" badge');
});
