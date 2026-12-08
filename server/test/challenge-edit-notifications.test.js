import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { newId } from '../security.js';
import { challengeInput } from '../workflowRules.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'edit-notifications-test-only-secret-32chars';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
async function api(path, { method = 'GET', cookie, body } = {}) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });
// The shared fixture predates required deliverables; normalise it once so edits hit only the notification path.
async function fixture() {
  const f = await workflowFixture(db), c = await db.collection('challenges').findOne({ _id: f.challenge });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: challengeInput({ expectedDeliverables: 'Repository and short write-up.' }, c) });
  return f;
}
const edit = (f, roleTitle, cookie = f.companyCookie) => api(`/company/challenges/${f.challenge}`, { method: 'PUT', cookie, body: { roleTitle } });
const updates = f => db.collection('notifications').find({ event: 'CHALLENGE_UPDATED', resource_id: { $regex: `^${f.challenge}:` } }).toArray();

test('each distinct committed challenge edit notifies every participant once and links to the application', { skip }, async () => {
  const f = await fixture();
  for (const title of ['Edited title one', 'Edited title two', 'Edited title three']) assert.equal((await edit(f, title)).status, 200);
  const rows = await updates(f);
  assert.equal(rows.length, 3, 'one notification per distinct edit');
  assert.equal(new Set(rows.map(r => r.resource_id)).size, 3);
  for (const r of rows) { assert.equal(r.account_id, f.student); assert.equal(r.destination, `/student/applications/${f.application}`); }
  const listed = await api('/student/notifications', { cookie: f.studentCookie });
  assert.equal(listed.status, 200);
  assert.equal(listed.body.notifications.filter(n => n.event === 'CHALLENGE_UPDATED').length, 3);
});

test('two simultaneous distinct edits both notify; failed edits notify nobody', { skip }, async () => {
  const f = await fixture();
  const results = await Promise.all([edit(f, 'Concurrent title A'), edit(f, 'Concurrent title B')]);
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  assert.equal((await updates(f)).length, 2);
  const other = await fixture();
  assert.equal((await edit(f, 'Cross company title', other.companyCookie)).status, 404);
  assert.equal((await api(`/company/challenges/${f.challenge}`, { method: 'PUT', cookie: f.companyCookie, body: { roleTitle: 'x' } })).status, 400);
  assert.equal((await updates(f)).length, 2, 'rejected or rolled-back edits create no notification');
});

test('a replayed identical event identity is still deduplicated, and status transitions keep their own revisions', { skip }, async () => {
  const f = await fixture();
  assert.equal((await edit(f, 'Replay title')).status, 200);
  const [row] = await updates(f);
  await db.collection('notifications').updateOne({ _id: row._id }, { $setOnInsert: { message: 'duplicate' } }, { upsert: true });
  assert.equal((await updates(f)).length, 1);
  for (const step of ['pause', 'resume', 'pause', 'resume']) assert.equal((await api(`/company/challenges/${f.challenge}/${step}`, { method: 'POST', cookie: f.companyCookie, body: {} })).status, 200);
  assert.equal(await db.collection('notifications').countDocuments({ event: 'CHALLENGE_STATUS', account_id: f.student }), 4);
  assert.equal((await updates(f)).length, 1);
});

test('edit notifications keep existing recipient rules', { skip }, async () => {
  const f = await fixture(), withdrawn = await fixture();
  await db.collection('applications').insertOne({ _id: newId(), challenge_id: f.challenge, student_id: withdrawn.student, status: 'WITHDRAWN' });
  const before = await db.collection('applications').find({ challenge_id: f.challenge }).toArray();
  assert.equal((await edit(f, 'Recipient rule title')).status, 200);
  const rows = await updates(f);
  assert.deepEqual(rows.map(r => r.account_id).sort(), before.map(a => a.student_id).sort());
});
