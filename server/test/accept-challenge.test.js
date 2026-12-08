import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { challengeEligibility } from '../eligibility.js';
import { newId } from '../security.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'accept-challenge-test-only-secret-32chars';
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
// A fresh eligible student: the shared fixture's application is removed so the student has none.
async function fresh() {
  const f = await workflowFixture(db);
  await db.collection('applications').deleteOne({ _id: f.application });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { accepted_count: 0 } });
  return f;
}
const accept = f => api(`/student/challenges/${f.challenge}/accept`, { method: 'POST', cookie: f.studentCookie });
const eligibility = f => api(`/student/challenges/${f.challenge}/eligibility`, { cookie: f.studentCookie });
const apps = f => db.collection('applications').find({ challenge_id: f.challenge, student_id: f.student }).toArray();
async function refused(f, code, status = 409) {
  const e = await eligibility(f);
  assert.equal(e.status, 200); assert.equal(e.body.eligible, false); assert.equal(e.body.code, code); assert.ok(e.body.reason.length > 10);
  const res = await accept(f);
  assert.equal(res.status, status, code); assert.equal(res.body.code, code); assert.equal(res.body.error, e.body.reason, 'same message in UI and API');
}

test('eligible student accepts: ACCEPTED, accepted_at, capacity counted, one audit, one notification, workspace unlocked', { skip }, async () => {
  const f = await fresh();
  const e = await eligibility(f);
  assert.equal(e.status, 200); assert.equal(e.body.eligible, true);
  const res = await accept(f);
  assert.equal(res.status, 201);
  assert.equal(res.body.application.status, 'ACCEPTED');
  const [a] = await apps(f);
  assert.equal(a.status, 'ACCEPTED'); assert.ok(a.accepted_at);
  assert.equal((await db.collection('challenges').findOne({ _id: f.challenge })).accepted_count, 1);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'application.accept', resource_id: a._id }), 1);
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS', resource_id: { $regex: `^${a._id}:` } }), 1);
  const start = await api(`/student/applications/${a._id}/start`, { method: 'POST', cookie: f.studentCookie });
  assert.equal(start.status, 200, 'workspace entry unlocked'); assert.equal(start.body.application.status, 'IN_PROGRESS');
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS', resource_id: { $regex: `^${a._id}:` } }), 2);
  const after = await eligibility(f);
  assert.equal(after.body.eligible, false); assert.equal(after.body.code, 'ALREADY_ACCEPTED'); assert.equal(after.body.applicationId, a._id);
  assert.deepEqual(Object.keys(e.body).sort(), ['code', 'eligible', 'reason'], 'no internal challenge or application document leaks');
  assert.deepEqual(Object.keys(after.body).sort(), ['applicationId', 'code', 'eligible', 'reason']);
  assert.deepEqual(Object.keys(res.body.application).sort(), ['appliedAt', 'challengeId', 'id', 'individualDeadline', 'startedAt', 'status']);
  assert.equal((await api(`/student/challenges/${f.challenge}/eligibility`)).status, 401, 'anonymous refused');
  assert.equal((await api(`/student/challenges/${f.challenge}/eligibility`, { cookie: f.companyCookie })).status, 401, 'company refused');
});

test('reason 1: unpublished, window not open, window closed, final deadline passed, company not approved', { skip }, async () => {
  const day = 86400000, iso = ms => new Date(Date.now() + ms).toISOString();
  for (const patch of [{ status: 'DRAFT' }, { status: 'PAUSED' }, { application_opens_at: iso(day) }, { application_closes_at: iso(-1000) }, { overall_deadline: iso(-1000) }]) {
    const f = await fresh();
    await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: patch });
    await refused(f, 'CHALLENGE_UNAVAILABLE');
    assert.equal((await apps(f)).length, 0, JSON.stringify(patch));
  }
  const f = await fresh();
  await db.collection('companies').updateOne({ _id: f.company }, { $set: { approval_status: 'SUSPENDED' } });
  await refused(f, 'CHALLENGE_UNAVAILABLE');
});

test('reason 2: an existing application refuses a second; double click and parallel accepts create exactly one', { skip }, async () => {
  const f = await fresh();
  const results = await Promise.all([accept(f), accept(f), accept(f)]);
  assert.equal(results.filter(r => r.status === 201).length, 1);
  for (const r of results.filter(r => r.status !== 201)) { assert.equal(r.status, 409); assert.equal(r.body.code, 'ALREADY_ACCEPTED'); }
  assert.equal((await apps(f)).length, 1);
  assert.equal((await db.collection('challenges').findOne({ _id: f.challenge })).accepted_count, 1);
  await refused(f, 'ALREADY_ACCEPTED');
  await db.collection('applications').updateOne({ challenge_id: f.challenge, student_id: f.student }, { $set: { status: 'WITHDRAWN' } });
  await refused(f, 'ALREADY_ACCEPTED');
});

test('a legacy PENDING application can be accepted by its student through the guarded transition', { skip }, async () => {
  const f = await workflowFixture(db);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'PENDING' } });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { accepted_count: 0 } });
  assert.equal((await eligibility(f)).body.eligible, true);
  const res = await accept(f);
  assert.equal(res.status, 201); assert.equal(res.body.application.id, f.application);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'ACCEPTED');
});

test('reason 3: capacity reached; the last place goes to one of two racing students', { skip }, async () => {
  const f = await fresh();
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { candidate_count: 1, accepted_count: 1 } });
  await refused(f, 'CAPACITY_REACHED');
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { accepted_count: 0 } });
  const g = await workflowFixture(db);
  await db.collection('applications').deleteOne({ _id: g.application });
  const other = { ...f, student: g.student, studentCookie: g.studentCookie };
  const results = await Promise.all([accept(f), accept(other)]);
  assert.equal(results.filter(r => r.status === 201).length, 1);
  const loser = results.find(r => r.status !== 201);
  assert.equal(loser.status, 409); assert.equal(loser.body.code, 'CAPACITY_REACHED');
  assert.equal((await db.collection('challenges').findOne({ _id: f.challenge })).accepted_count, 1);
});

test('skill assessments never gate acceptance (amendment: no assessment condition)', { skip }, async () => {
  const f = await fresh(), ts = new Date().toISOString();
  await db.collection('skill_assessments').insertOne({ _id: newId(), company_id: newId(), title: 'Node check', related_skill: 'Node', status: 'PUBLISHED', created_at: ts });
  assert.equal((await eligibility(f)).body.eligible, true);
  assert.equal((await accept(f)).status, 201);
});

test('reason 4: an inactive or suspended student account cannot accept, through the API or the shared check', { skip }, async () => {
  const f = await fresh();
  await db.collection('student_users').updateOne({ _id: f.account }, { $set: { account_status: 'SUSPENDED' } });
  const res = await accept(f);
  assert.equal(res.status, 403);
  assert.equal((await apps(f)).length, 0);
  const direct = await challengeEligibility(db, f.challenge, f.student);
  assert.equal(direct.eligible, false); assert.equal(direct.code, 'ACCOUNT_INACTIVE');
});

test('decision D1: the company accept/reject routes and the old apply route no longer exist', { skip }, async () => {
  const f = await workflowFixture(db);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'PENDING' } });
  for (const action of ['accept', 'reject']) assert.equal((await api(`/company/applications/${f.application}/${action}`, { method: 'POST', cookie: f.companyCookie, body: {} })).status, 404);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'PENDING');
  assert.equal((await api(`/student/challenges/${f.challenge}/applications`, { method: 'POST', cookie: f.studentCookie })).status, 404);
  assert.equal((await api(`/student/challenges/${f.challenge}/accept`, { method: 'POST', cookie: f.companyCookie })).status, 401);
});

test('FRD section 3: Objective is stored from the company form and shown to students', { skip }, async () => {
  const f = await fresh(), c = await db.collection('challenges').findOne({ _id: f.challenge });
  const { challengeInput } = await import('../workflowRules.js');
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: challengeInput({ expectedDeliverables: 'Repository and short write-up.' }, c) });
  const edit = await api(`/company/challenges/${f.challenge}`, { method: 'PUT', cookie: f.companyCookie, body: { objective: 'A working prototype that halves review time.' } });
  assert.equal(edit.status, 200); assert.equal(edit.body.challenge.objective, 'A working prototype that halves review time.');
  const shown = await api(`/challenges/${f.challenge}`);
  assert.equal(shown.body.challenge.objective, 'A working prototype that halves review time.');
  for (const key of ['roleTitle', 'domain', 'taskDescription', 'expectedDeliverables', 'overallDeadline', 'evaluationCriteria', 'requiredSkills']) assert.ok(key in shown.body.challenge, key);
  assert.equal((await api(`/company/challenges/${f.challenge}`, { method: 'PUT', cookie: f.companyCookie, body: { objective: 'x'.repeat(5001) } })).status, 400);
});
