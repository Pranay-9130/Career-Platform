import test from 'node:test';
import assert from 'node:assert/strict';
import { api, loadService } from './support/serviceHarness.mjs';

const { authService } = await loadService('authService.js');
const { resetApiWarmup } = await loadService('apiWarmup.js');

function fail(config, status) {
  const error = new Error(status ? `Request failed with status code ${status}` : 'timeout of 25000ms exceeded');
  error.config = config;
  if (status) error.response = { status, data: { detail: 'x' }, headers: {}, config };
  else error.code = 'ECONNABORTED';
  return error;
}

function script(answers) {
  const calls = [];
  api.defaults.adapter = async (config) => {
    calls.push(`${(config.method || 'get').toLowerCase()} ${config.url}`);
    const next = answers[config.url]?.shift() ?? 200;
    if (next !== 200) throw fail(config, next === 'timeout' ? 0 : next);
    const data = config.url === '/health'
      ? { status: 'healthy' }
      : { access_token: 't', user: { id: 1, email: 'a@example.com', role: 'student' } };
    return { status: 200, statusText: 'OK', headers: {}, config, data };
  };
  return calls;
}

test('login waits for the health check before posting credentials', async () => {
  resetApiWarmup();
  const calls = script({ '/health': [503, 200] });
  await authService.login({ email: 'a@example.com', password: 'pw' });
  assert.deepEqual(calls.slice(0, 3), ['get /health', 'get /health', 'post /auth/login']);
  authService.clearAuth();
});

test('login retries once after a timeout instead of failing', async () => {
  resetApiWarmup();
  const calls = script({ '/auth/login': ['timeout'] });
  const data = await authService.login({ email: 'a@example.com', password: 'pw' });
  assert.equal(data.access_token, 't');
  assert.equal(calls.filter((c) => c === 'post /auth/login').length, 2);
  authService.clearAuth();
});

test('a 503 on sign in checks health again even if the API answered a moment ago', async () => {
  resetApiWarmup();
  const calls = script({ '/auth/login': [503], '/health': [200, 503, 200] });
  const data = await authService.login({ email: 'a@example.com', password: 'pw' });
  assert.equal(data.access_token, 't');
  assert.deepEqual(calls, ['get /health', 'post /auth/login', 'get /health', 'get /health', 'post /auth/login']);
  authService.clearAuth();
});

test('login does not retry a wrong password', async () => {
  resetApiWarmup();
  const calls = script({ '/auth/login': [401] });
  await assert.rejects(authService.login({ email: 'a@example.com', password: 'bad' }));
  assert.equal(calls.filter((c) => c === 'post /auth/login').length, 1);
});

test('Google sign in also retries once after a gateway error', async () => {
  resetApiWarmup();
  const calls = script({ '/auth/google': [502] });
  const data = await authService.googleLogin('credential');
  assert.equal(data.access_token, 't');
  assert.equal(calls.filter((c) => c === 'post /auth/google').length, 2);
  authService.clearAuth();
});

test('register waits for the API but never sends the form twice', async () => {
  resetApiWarmup();
  const calls = script({ '/health': [503, 200], '/auth/register': ['timeout'] });
  await assert.rejects(authService.register({ email: 'a@example.com' }));
  assert.deepEqual(calls.filter((c) => c !== 'get /health'), ['post /auth/register']);
  assert.equal(calls[0], 'get /health');
});

test('slow server copy says it can take up to a minute', async () => {
  const { SLOW_SERVER_MESSAGE } = await import('../src/hooks/useSlowHint.js');
  assert.match(SLOW_SERVER_MESSAGE, /up to a minute/);
  const { classifyLoginError } = await loadService('authErrors.js');
  assert.match(classifyLoginError({ code: 'ECONNABORTED' }).message, /server is still starting/i);
});
