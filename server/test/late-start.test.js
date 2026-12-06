import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'late-start-test-only-secret-at-least-32';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`;
let ip = 0;
async function api(path, { method = 'POST', cookie, body = {} } = {}) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `192.0.2.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}) }, ...(method === 'GET' ? {} : { body: JSON.stringify(body) }) });
  return { status: res.status, body: await res.json() };
}
const start = (f, body, cookie = f.studentCookie) => api(`/student/applications/${f.application}/start`, { cookie, body });
const setOverall = (f, at) => db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { overall_deadline: new Date(at).toISOString() } });
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });

test('full-window start retains normal response with deadlineShortened false', { skip }, async () => {
  const f = await workflowFixture(db), result = await start(f);
  assert.equal(result.status, 200);
  assert.equal(result.body.application.deadlineShortened, false);
  assert.equal(Date.parse(result.body.application.individualDeadline) - Date.parse(result.body.application.startedAt), 2 * 86400000);
});
test('shortened start requires literal true and leaves application and transaction revisions unchanged', { skip }, async () => {
  const f = await workflowFixture(db), overall = Date.now() + 4 * 3600000;
  await setOverall(f, overall);
  const before = await db.collection('applications').findOne({ _id: f.application });
  const challengeBefore = await db.collection('challenges').findOne({ _id: f.challenge });
  for (const body of [{}, { acceptShortenedWindow: false }, { acceptShortenedWindow: 'true' }, { acceptShortenedWindow: 1 }]) {
    const result = await start(f, body);
    assert.equal(result.status, 409);
    assert.equal(result.body.code, 'LATE_START_CONFIRMATION_REQUIRED');
    assert.equal(result.body.normalDurationDays, 2);
    assert.ok(result.body.grantedHours > 3.9 && result.body.grantedHours <= 4);
    assert.equal(result.body.grantedDeadline, new Date(overall).toISOString());
    assert.equal(result.body.overallDeadline, result.body.grantedDeadline);
    assert.deepEqual(await db.collection('applications').findOne({ _id: f.application }), before);
    assert.deepEqual(await db.collection('challenges').findOne({ _id: f.challenge }), challengeBefore);
  }
});
test('confirmed shortened start receives capped deadline and both views retain it', { skip }, async () => {
  const f = await workflowFixture(db), overall = Date.now() + 4 * 3600000;
  await setOverall(f, overall);
  const result = await start(f, { acceptShortenedWindow: true });
  assert.equal(result.status, 200);
  assert.equal(result.body.application.deadlineShortened, true);
  assert.equal(result.body.application.normalDurationDays, 2);
  assert.ok(result.body.application.grantedHours > 3.9);
  assert.equal(result.body.application.individualDeadline, new Date(overall).toISOString());
  for (const [path, cookie] of [['/student/applications', f.studentCookie], [`/company/challenges/${f.challenge}/applications`, f.companyCookie]]) {
    const view = await api(path, { method: 'GET', cookie });
    assert.equal(view.status, 200);
    assert.equal(view.body.applications.find(a => a.id === f.application).individualDeadline, new Date(overall).toISOString());
  }
});
test('under one hour cannot start even with explicit confirmation', { skip }, async () => {
  const f = await workflowFixture(db); await setOverall(f, Date.now() + 3599000);
  const result = await start(f, { acceptShortenedWindow: true });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'START_WINDOW_TOO_SHORT');
  assert.match(result.body.error, /final deadline.*too close/i);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'ACCEPTED');
});
test('expired final deadline keeps the existing conflict', { skip }, async () => {
  const f = await workflowFixture(db); await setOverall(f, Date.now() - 1000);
  const result = await start(f, { acceptShortenedWindow: true });
  assert.equal(result.status, 409); assert.equal(result.body.code, 'CONFLICT');
});
test('concurrent and repeated starts create exactly one start', { skip }, async () => {
  const f = await workflowFixture(db);
  const results = await Promise.all([start(f), start(f)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const before = await db.collection('applications').findOne({ _id: f.application });
  assert.equal((await start(f)).status, 409);
  assert.deepEqual(await db.collection('applications').findOne({ _id: f.application }), before);
});
test('exactly one hour is accepted; other roles and another student cannot start', { skip }, async t => {
  const f = await workflowFixture(db), other = await workflowFixture(db);
  for (const cookie of [undefined, f.companyCookie, f.adminCookie]) {
    const result = await api(`/student/applications/${f.application}/start`, { cookie });
    assert.equal(result.status, 401);
  }
  assert.equal((await start(f, {}, other.studentCookie)).status, 404);
  const fixed = Date.now(); t.mock.method(Date, 'now', () => fixed);
  await setOverall(f, fixed + 3600000);
  assert.equal((await start(f, { acceptShortenedWindow: true })).status, 200);
});
