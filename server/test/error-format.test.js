import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { newId, newSecret, sha256 } from '../security.js';

process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'error-format-test-only-secret-at-least-32';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`;
let ip = 0;
async function api(path, { method = 'GET', cookie, body, headers = {}, address } = {}) {
  const n = ++ip;
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': address || `198.18.${Math.floor(n / 250)}.${n % 250 + 1}`, ...(cookie ? { cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json(), headers: res.headers };
}
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });
async function fixture() {
  const company = newId(), user = newId(), account = newId(), admin = newId(), token = newSecret();
  await db.collection('companies').insertOne({ _id: company, company_name: 'Error Test', email: `${company}@example.test`, approval_status: 'APPROVED' });
  await db.collection('users').insertOne({ _id: user, company_id: company, user_id: `OSF-${user}`, email_verified: 1 });
  await db.collection('student_users').insertOne({ _id: account, email: `${account}@example.test`, account_status: 'DISABLED' });
  await db.collection('admin_users').insertOne({ _id: admin, email: `${admin}@example.test`, account_status: 'ACTIVE' });
  for (const [collection, owner] of [['sessions', { user_id: user }], ['student_sessions', { student_user_id: account }], ['admin_sessions', { admin_id: admin }]]) {
    await db.collection(collection).insertOne({ _id: newId(), ...owner, token_hash: sha256(token), expires_at: Date.now() + 3600000 });
  }
  return { company, companyCookie: `osf_session=${token}`, studentCookie: `osf_student_session=${token}`, adminCookie: `osf_admin_session=${token}` };
}
function check(result, status, code) {
  assert.equal(result.status, status, JSON.stringify(result.body));
  assert.equal(result.body.code, code);
  assert.equal(typeof result.body.error, 'string');
  assert.ok(result.body.next?.length > 4);
  if (status !== 400) assert.equal(result.body.fields, undefined);
  if (status !== 429) assert.equal(result.body.retryAfterSeconds, undefined);
  if (status < 500) assert.equal(result.body.requestId, undefined);
}

test('real routes produce validation, session, permission, origin, not-found, conflict, size and rate-limit codes', { skip }, async () => {
  const f = await fixture();
  const invalid = await api('/student/auth/register', { method: 'POST', body: {} });
  check(invalid, 400, 'VALIDATION_FAILED');
  assert.ok(Object.keys(invalid.body.fields).length > 0);
  for (const [path, cookie] of [['/auth/session', 'osf_session'], ['/student/auth/session', 'osf_student_session'], ['/admin/auth/session', 'osf_admin_session']]) {
    check(await api(path), 401, 'UNAUTHENTICATED');
    for (const value of ['revoked', '%', '']) check(await api(path, { cookie: `${cookie}=${value}` }), 401, 'SESSION_EXPIRED');
  }
  check(await api('/student/auth/session', { cookie: f.studentCookie }), 403, 'PERMISSION_DENIED');
  check(await api('/auth/login', { method: 'POST', body: {}, headers: { origin: 'https://foreign.example.test' } }), 403, 'ORIGIN_NOT_ALLOWED');
  check(await api('/company/challenges/missing', { cookie: f.companyCookie }), 404, 'NOT_FOUND');
  const challenge = newId();
  await db.collection('challenges').insertOne({ _id: challenge, company_id: f.company, status: 'ARCHIVED' });
  check(await api(`/company/challenges/${challenge}/close`, { method: 'POST', cookie: f.companyCookie, body: {} }), 409, 'CONFLICT');
  check(await api('/auth/login', { method: 'POST', body: { password: 'x'.repeat(40000) } }), 413, 'TOO_LARGE');
  for (let i = 0; i < 10; i++) await api('/auth/login', { method: 'POST', address: '198.19.0.1', body: { userId: 'absent', password: 'wrong' } });
  const limited = await api('/auth/login', { method: 'POST', address: '198.19.0.1', body: { userId: 'absent', password: 'wrong' } });
  check(limited, 429, 'RATE_LIMITED');
  assert.ok(limited.body.retryAfterSeconds > 0);
  assert.equal(limited.body.retryAfterSeconds, Number(limited.headers.get('retry-after')));
});

for (const state of ['PENDING_APPROVAL', 'UNDER_REVIEW', 'MORE_INFORMATION_REQUIRED', 'REJECTED', 'SUSPENDED']) test(`every restricted company route reports ${state}`, { skip }, async t => {
  const f = await fixture();
  const flatten = stack => stack.flatMap(layer => layer.route ? [layer.route] : layer.handle?.stack ? flatten(layer.handle.stack) : []);
  const routes = flatten(app.router.stack);
  const guard = routes.find(r => r.path === '/company/challenges' && r.methods.get).stack[0].handle;
  const restricted = routes.filter(r => r.stack.some(layer => layer.handle === guard));
  assert.ok(restricted.length >= 30, `guard coverage unexpectedly small: ${restricted.length}`);
  t.diagnostic(`${restricted.length} guarded route declarations checked`);
    await db.collection('companies').updateOne({ _id: f.company }, { $set: { approval_status: state } });
    for (const route of restricted) {
      const path = route.path.replace(/:[A-Za-z]+/g, 'missing');
      const result = await api(path, { method: Object.keys(route.methods)[0].toUpperCase(), cookie: f.companyCookie, body: route.methods.get ? undefined : {} });
      check(result, 403, 'COMPANY_NOT_APPROVED');
      assert.ok(result.body.error.includes(state), `${path}: message names ${state}`);
      assert.ok(result.body.next.includes(state), `${path}: next names ${state}`);
    }
});

test('unexpected real-route failure has a traceable request id and no internal details', { skip }, async t => {
  const health = app.router.stack.find(layer => layer.route?.path === '/api/health').route.stack[0];
  const original = health.handle;
  health.handle = (_req, _res, next) => next(new Error('INTERNAL_SECRET_SENTINEL'));
  t.after(() => { health.handle = original; });
  const logs = t.mock.method(console, 'error', () => {});
  const result = await api('/health');
  check(result, 500, 'SERVER_ERROR');
  assert.match(result.body.requestId, /^[a-f0-9-]{16,}$/);
  assert.equal(JSON.stringify(result.body).includes('INTERNAL_SECRET_SENTINEL'), false);
  assert.ok(logs.mock.calls.some(call => call.arguments.join(' ').includes(result.body.requestId)));
});

test('shared client request exposes error metadata while retaining its message', async t => {
  const { api: clientApi } = await import('../../client/src/api.js');
  const payload = { error: 'Invalid input.', code: 'VALIDATION_FAILED', next: 'Fix the field.', fields: { email: 'Invalid email.' }, requestId: 'test-request-id' };
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(payload), { status: 400, headers: { 'content-type': 'application/json' } }));
  await assert.rejects(clientApi.register({}), error => {
    assert.equal(error.message, payload.error);
    for (const key of ['code', 'next', 'fields', 'requestId']) assert.deepEqual(error[key], payload[key]);
    return true;
  });
});
