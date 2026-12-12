// The browser's shared fetch layer (client/src/ui/states/http.js) run against a scripted server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { osfFetch } from '../../client/src/ui/states/http.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
async function withServer(script, run) {
  const calls = [], real = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => { calls.push(`${options.method || 'GET'} ${url}`); return script(String(url)); };
  try { return await run(calls); } finally { globalThis.fetch = real; }
}

test('a sign-in that stops at the one-time code is not treated as a failed sign-in', async () => {
  for (const panel of ['admin', 'support']) {
    await withServer(url => (url.endsWith('/auth/login') ? json({ twoFactorRequired: true, pendingToken: 'pending' }) : json({ error: 'Sign in.' }, 401)), async calls => {
      const response = await osfFetch(`/api/${panel}/auth/login`, { method: 'POST' });
      assert.equal(response.ok, true, panel);
      assert.deepEqual(await response.json(), { twoFactorRequired: true, pendingToken: 'pending' });
      assert.deepEqual(calls, [`POST /api/${panel}/auth/login`], `${panel}: no session check before the code is entered`);
    });
  }
});

test('a finished sign-in is still confirmed through the session route, for every role', async () => {
  const sessions = { admin: 'admin@example.test', support: 'support@example.test', student: 'student@example.test', company: null };
  for (const [role, email] of Object.entries(sessions)) {
    const prefix = role === 'company' ? '/api' : `/api/${role}`;
    await withServer(url => (url.endsWith('/auth/session') ? json(role === 'company' ? { authenticated: true, userId: 'OSF-1' } : { authenticated: true, email }) : json({ authenticated: true })), async calls => {
      const response = await osfFetch(`${prefix}/auth/login`, { method: 'POST' });
      assert.equal(response.ok, true, role);
      assert.deepEqual(calls, [`POST ${prefix}/auth/login`, `GET ${prefix}/auth/session`], role);
    });
  }
  // A sign-in the server did not really complete is reported as the failure it is.
  await withServer(url => (url.endsWith('/auth/session') ? json({ error: 'Sign in.' }, 401) : json({ authenticated: true })), async () => {
    assert.equal((await osfFetch('/api/admin/auth/login', { method: 'POST' })).status, 401);
  });
});

test('an ended session sends each panel to its own sign-in page', async () => {
  const assigned = [], real = globalThis.location;
  for (const [path, login] of [['/api/support/contact-requests', '/support/login'], ['/api/admin/evaluations', '/admin/login'], ['/api/student/applications', '/student/login'], ['/api/company/profile', '/login']]) {
    globalThis.location = { pathname: '/somewhere', search: '?x=1', assign: target => assigned.push(target) };
    try { await withServer(() => json({ error: 'Sign in to continue.' }, 401), () => osfFetch(path)); } finally { globalThis.location = real; }
    assert.equal(assigned.at(-1), `${login}?next=${encodeURIComponent('/somewhere?x=1')}`, path);
  }
  // A page that is already the sign-in page is not reloaded in a loop.
  globalThis.location = { pathname: '/support/login', search: '', assign: target => assigned.push(target) };
  const before = assigned.length;
  try { await withServer(() => json({ error: 'Sign in to continue.' }, 401), () => osfFetch('/api/support/contact-requests')); } finally { globalThis.location = real; }
  assert.equal(assigned.length, before);
});
