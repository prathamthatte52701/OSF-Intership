import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';

// This is an explicit real standalone rejection fixture, NOT the test-runner fallback.
// The full suite still uses the one shared replica set; this fixture proves unsupported deployments fail closed.
const standalone = await MongoMemoryServer.create({ instance: { storageEngine: 'wiredTiger' } });
process.env.MONGODB_URI = standalone.getUri();
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'standalone-test-only-secret-at-least-32';
const mongo = await useThrowawayDb();
const warnings = [], originalWarn = console.warn;
let backend;
try {
  console.warn = (...args) => warnings.push(args.join(' '));
  backend = await import('../index.js');
} finally { console.warn = originalWarn; }
const server = createServer(backend.app);
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/api`;
test.after(async () => {
  server.closeAllConnections(); await new Promise(r => server.close(r));
  await backend.closeDatabase(); await mongo.drop(); await standalone.stop();
});

test('real standalone startup warns honestly and names every transaction-dependent FRD feature', { skip }, () => {
  assert.equal(mongo.supportsTransactions, false);
  const message = warnings.join(' ');
  for (const text of ['replica set', 'accept a challenge', 'OSF evaluation', 'cross-questioning', 'shortlisting', 'company stage', 'README']) assert.ok(message.includes(text), text);
});

test('all transaction-dependent endpoints return actionable503 without partial writes on a standalone', { skip }, async () => {
  const f = await workflowFixture(mongo.db);
  const paths = [
    [`/student/challenges/${f.challenge}/accept`, 'POST', f.studentCookie, {}],
    [`/admin/evaluations/${f.application}`, 'PUT', f.adminCookie, { solutionQuality: 5, relevance: 5, studentContribution: 5, outcome: 'RECOMMEND_SHORTLIST' }],
    [`/admin/evaluations/${f.application}/questions`, 'POST', f.adminCookie, { questions: ['Explain how you tested this.'], responseDeadline: new Date(Date.now() + 3600000).toISOString() }],
    [`/student/applications/${f.application}/questions/round`, 'PUT', f.studentCookie, { answers: {} }],
    [`/admin/challenges/${f.challenge}/shortlist`, 'POST', f.adminCookie, { shortlisted: [f.application] }],
    [`/admin/applications/${f.application}/company-stage`, 'POST', f.adminCookie, { companyDisclosed: true }],
  ];
  for (const [path, method, cookie, body] of paths) {
    const res = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    assert.equal(res.status, 503, `${path}: ${JSON.stringify(data)}`);
    assert.match(data.error, /replica set/); assert.match(data.error, /README/);
  }
  assert.equal(await mongo.db.collection('osf_evaluations').countDocuments({}), 0);
  assert.equal(await mongo.db.collection('cross_questions').countDocuments({}), 0);
  assert.equal(await mongo.db.collection('notifications').countDocuments({}), 0);
  assert.equal(await mongo.db.collection('audit_logs').countDocuments({}), 0);
  assert.equal((await mongo.db.collection('applications').findOne({ _id: f.application })).status, 'ACCEPTED');
  assert.equal((await mongo.db.collection('challenges').findOne({ _id: f.challenge })).accepted_count, 1);
});
