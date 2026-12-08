import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Collection } from 'mongodb';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'answer-revision-test-only-secret-32chars';
const mongo = await useThrowawayDb(), db = mongo?.db;
const backend = mongo && await import('../index.js');
const server = backend && createServer(backend.app);
if (server) { backend.app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await backend?.closeDatabase(); await mongo?.drop(); });
async function api(path, cookie, body, method = 'PUT') {
  const res = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}` }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
async function fresh() {
  const f = await workflowFixture(db);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'UNDER_REVIEW' } });
  const res = await api(`/admin/evaluations/${f.application}/questions`, f.adminCookie, { questions: ['How did you validate the implementation?'], responseDeadline: new Date(Date.now() + 3600000).toISOString() }, 'POST');
  assert.equal(res.status, 201);
  return { ...f, round: res.body.round, key: res.body.round.questions[0].id };
}
const answer = (f, text) => api(`/student/applications/${f.application}/questions/${f.round.id}`, f.studentCookie, { answers: { [f.key]: text } });
const notes = f => db.collection('notifications').find({ account_id: f.admin, event: 'CROSS_QUESTIONS_ANSWERED' }).toArray();
const audits = f => db.collection('audit_logs').countDocuments({ resource_id: f.application, action: 'cross_questions.answer' });

test('distinct answer saves notify OSF, canonical replay changes nothing, and every event links to the evaluation', { skip }, async () => {
  const f = await fresh();
  assert.equal((await answer(f, 'Integration tests.')).status, 200);
  assert.equal((await notes(f)).length, 1); assert.equal(await audits(f), 1);
  assert.equal((await answer(f, 'Integration and concurrency tests.')).status, 200);
  const list = await notes(f);
  assert.equal(list.length, 2); assert.equal(new Set(list.map(n => n._id)).size, 2);
  assert.equal(await audits(f), 2);
  for (const n of list) assert.equal(n.destination, `/admin/evaluations/${f.application}`);
  const before = await db.collection('cross_questions').findOne({ _id: f.round.id });
  assert.equal((await answer(f, '  Integration and concurrency tests.  ')).status, 200);
  assert.deepEqual(await db.collection('cross_questions').findOne({ _id: f.round.id }), before);
  assert.equal((await notes(f)).length, 2); assert.equal(await audits(f), 2);
});

test('concurrent identical answers commit once, and deadline/state locks remain enforced', { skip }, async () => {
  const f = await fresh();
  const result = await Promise.all(Array.from({ length: 4 }, () => answer(f, 'Repeated save.')));
  assert.ok(result.every(r => r.status === 200), JSON.stringify(result));
  assert.equal((await notes(f)).length, 1); assert.equal(await audits(f), 1);
  await db.collection('cross_questions').updateOne({ _id: f.round.id }, { $set: { response_deadline: new Date(Date.now() - 1000).toISOString() } });
  assert.equal((await answer(f, 'Too late.')).status, 409);
  assert.equal((await notes(f)).length, 1);
});

test('a concurrent OSF status change locks answers without a snapshot write skew', { skip }, async () => {
  const f = await fresh(), original = Collection.prototype.findOne;
  let moved = false;
  Collection.prototype.findOne = async function (filter, opts) {
    const doc = await original.call(this, filter, opts);
    if (!moved && this.collectionName === 'applications' && filter._id === f.application && opts?.session && doc?.status === 'CROSS_QUESTIONING') {
      moved = true;
      assert.equal((await api(`/admin/applications/${f.application}/status`, f.adminCookie, { status: 'UNDER_REVIEW' }, 'POST')).status, 200);
    }
    return doc;
  };
  let res;
  try { res = await answer(f, 'Should not be saved after review moved.'); }
  finally { Collection.prototype.findOne = original; }
  assert.equal(moved, true); assert.equal(res.status, 409);
  assert.deepEqual((await db.collection('cross_questions').findOne({ _id: f.round.id })).answers, {});
  assert.equal((await notes(f)).length, 0); assert.equal(await audits(f), 0);
});

test('a failed answer notification rolls back answers, revision, application lock and audit', { skip }, async () => {
  const f = await fresh(), original = Collection.prototype.updateOne;
  const before = await Promise.all([db.collection('applications').findOne({ _id: f.application }), db.collection('cross_questions').findOne({ _id: f.round.id })]);
  Collection.prototype.updateOne = function (filter, update, ...rest) {
    if (this.collectionName === 'notifications' && update?.$setOnInsert?.event === 'CROSS_QUESTIONS_ANSWERED') throw new Error('injected answer notification failure');
    return original.call(this, filter, update, ...rest);
  };
  try { assert.equal((await answer(f, 'Rollback test.')).status, 500); }
  finally { Collection.prototype.updateOne = original; }
  assert.deepEqual(await Promise.all([db.collection('applications').findOne({ _id: f.application }), db.collection('cross_questions').findOne({ _id: f.round.id })]), before);
  assert.equal((await notes(f)).length, 0); assert.equal(await audits(f), 0);
});
