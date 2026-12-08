import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { APPLICATION_STATUSES, LEGACY_APPLICATION_STATUSES } from '../applicationStatus.js';
import { APPLICATION_STATUSES as CLIENT_STATUSES } from '../../client/src/ui/applicationStatus.js';
import { migrateApplicationStatus } from '../scripts/migrate-application-status.js';
import { createWorkflowRepo } from '../repositories/mongo/workflow.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
import { newId } from '../security.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'application-status-test-only-secret-32ch';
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

test('one vocabulary: server list has no retired spelling and the client mirror matches it exactly', () => {
  for (const legacy of Object.keys(LEGACY_APPLICATION_STATUSES)) assert.ok(!APPLICATION_STATUSES.includes(legacy), legacy);
  assert.ok(APPLICATION_STATUSES.includes('PENDING'));
  assert.deepEqual([...CLIENT_STATUSES], [...APPLICATION_STATUSES]);
});

test('every application writer uses the canonical status', { skip }, async () => {
  const f = await workflowFixture(db), student = newId(), account = newId();
  await db.collection('students').insertOne({ _id: student, account_id: account, full_name: 'Second Student' });
  await db.collection('student_users').insertOne({ _id: account, email: `${account}@example.test`, email_verified: 1, account_status: 'ACTIVE' });
  const result = await createWorkflowRepo(mongo, createGovernanceRepo(mongo)).accept(f.challenge, student);
  assert.equal(result.status, 'ACCEPTED');
  assert.ok(APPLICATION_STATUSES.includes(result.status));
  assert.equal((await db.collection('applications').findOne({ _id: result._id })).status, 'ACCEPTED');
});

test('a fresh application counts on the student dashboard and every status filters correctly for admin', { skip }, async () => {
  const f = await workflowFixture(db), ts = new Date().toISOString();
  await db.collection('applications').deleteOne({ _id: f.application });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { accepted_count: 0 } });
  const created = await api(`/student/challenges/${f.challenge}/accept`, { method: 'POST', cookie: f.studentCookie });
  assert.equal(created.status, 201);
  assert.equal(created.body.application.status, 'ACCEPTED');
  const dash = await api('/student/dashboard', { cookie: f.studentCookie });
  assert.equal(dash.status, 200);
  assert.equal(dash.body.applied, 1, 'fresh application is counted');
  const ids = {};
  for (const status of APPLICATION_STATUSES.filter(s => s !== 'ACCEPTED')) {
    ids[status] = newId();
    await db.collection('applications').insertOne({ _id: ids[status], challenge_id: f.challenge, student_id: newId(), status, applied_at: ts, created_at: ts, updated_at: ts });
  }
  ids.ACCEPTED = created.body.application.id;
  for (const status of APPLICATION_STATUSES) {
    const res = await api(`/admin/applications?challengeId=${f.challenge}&status=${status}`, { cookie: f.adminCookie });
    assert.equal(res.status, 200, status);
    assert.deepEqual(res.body.applications.map(a => a.id ?? a._id), [ids[status]], status);
  }
});

test('legacy APPLIED rows are stuck until migrated; migration is idempotent and touches nothing else', { skip }, async () => {
  const f = await workflowFixture(db), legacy = newId(), other = newId(), ts = new Date().toISOString();
  // The fixture student's own application is the legacy row, so the student's real session can be used.
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED' }, $unset: { student_id: '' } });
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { student_id: newId() } });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { accepted_count: 0 } });
  const legacyCookie = f.studentCookie;
  await db.collection('applications').insertOne({ _id: legacy, challenge_id: f.challenge, student_id: f.student, status: 'APPLIED', applied_at: ts, created_at: ts, updated_at: ts });
  await db.collection('applications').insertOne({ _id: other, challenge_id: f.challenge, student_id: newId(), status: 'WITHDRAWN', applied_at: ts, created_at: ts, updated_at: ts });
  assert.equal((await api(`/student/challenges/${f.challenge}/eligibility`, { cookie: legacyCookie })).body.code, 'ALREADY_ACCEPTED', 'APPLIED blocks its student from accepting');
  const before = await db.collection('applications').find({ _id: { $in: [f.application, other] } }).sort({ _id: 1 }).toArray();
  assert.ok((await migrateApplicationStatus(db)).APPLIED >= 1);
  assert.equal((await db.collection('applications').findOne({ _id: legacy })).status, 'PENDING');
  assert.deepEqual(await migrateApplicationStatus(db), { APPLIED: 0 }, 'second run changes nothing');
  assert.deepEqual(await db.collection('applications').find({ _id: { $in: [f.application, other] } }).sort({ _id: 1 }).toArray(), before);
  assert.equal(await db.collection('applications').countDocuments({ status: 'APPLIED' }), 0);
  assert.equal((await api(`/student/challenges/${f.challenge}/accept`, { method: 'POST', cookie: legacyCookie })).status, 201, 'migrated row can be accepted by its student');
});
