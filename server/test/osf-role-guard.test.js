import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'osf-role-guard-test-only-secret-32chars';
const mongo = await useThrowawayDb(), db = mongo?.db;
const backend = mongo && await import('../index.js');
const server = backend && createServer(backend.app);
if (server) { backend.app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await backend?.closeDatabase(); await mongo?.drop(); });
const endpoints = [
  ['/admin/evaluations', 'GET', undefined, 200],
  ['/admin/evaluations/missing/questions', 'POST', { questions: ['Explain how the work was tested.'], responseDeadline: new Date(Date.now() + 3600000).toISOString() }, 404],
  ['/admin/challenges/missing/shortlist', 'GET', undefined, 404],
  ['/admin/applications/missing/company-stage', 'POST', { companyDisclosed: true }, 404],
  ['/admin/applications/missing/status', 'POST', { status: 'UNDER_REVIEW' }, 404],
];
async function api([path, method, body], cookie) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: res.status, body: await res.json() };
}

test('every OSF-only feature, including application status, gives signed-in other roles the same403 contract', { skip }, async () => {
  const f = await workflowFixture(db);
  for (const cookie of [f.studentCookie, f.companyCookie]) for (const endpoint of endpoints) {
    const res = await api(endpoint, cookie);
    assert.equal(res.status, 403, endpoint[0]); assert.equal(res.body.code, 'PERMISSION_DENIED');
  }
  assert.equal(await db.collection('audit_logs').countDocuments({}), 0);
  assert.equal(await db.collection('notifications').countDocuments({}), 0);
});

test('OSF role classification never substitutes for admin authentication; mixed valid admin sessions keep working', { skip }, async () => {
  const f = await workflowFixture(db);
  for (const endpoint of endpoints) {
    assert.equal((await api(endpoint)).status, 401, `anonymous ${endpoint[0]}`);
    assert.equal((await api(endpoint, `osf_admin_session=not-a-valid-session; ${f.studentCookie}`)).status, 401, `forged admin ${endpoint[0]}`);
    assert.equal((await api(endpoint, `${f.adminCookie}; ${f.studentCookie}; ${f.companyCookie}`)).status, endpoint[3], `valid admin ${endpoint[0]}`);
  }
});
