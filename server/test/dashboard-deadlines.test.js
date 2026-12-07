import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { newId } from '../security.js';
import { taskTiming } from '../analytics.js';

process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'dashboard-deadline-isolated-only-secret-32';
const mongo = await useThrowawayDb(), db = mongo?.db;
const backend = mongo && await import('../index.js');
const server = backend && createServer(backend.app);
if (server) await new Promise(r => server.listen(0, '127.0.0.1', r));
const api = async (path, cookie) => {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { headers: { cookie } });
  assert.equal(res.status, 200); return res.json();
};
test.after(async () => {
  if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); }
  await backend?.closeDatabase(); await mongo?.drop();
});

test('dashboard timing follows effective deadlines before, at and after expiry without relaxing workflow states', () => {
  const now = Date.parse('2026-12-07T12:00:00Z'), iso = ms => new Date(ms).toISOString();
  const a = { status: 'IN_PROGRESS', started_at: iso(now - 3600000), individual_deadline: iso(now + 7200000) };
  for (const offset of [-1, 0, 1]) {
    const c = { status: 'CLOSED', overall_deadline: iso(now + offset) };
    const timing = taskTiming(a, c, now);
    assert.equal(timing.deadline, c.overall_deadline);
    assert.equal(timing.ongoing, offset > 0);
    assert.equal(taskTiming({ ...a, status: 'SUBMITTED' }, c, now, { submitted: true }).evaluable, offset <= 0);
  }
  const c = { status: 'PUBLISHED', overall_deadline: iso(now + 86400000) };
  assert.equal(taskTiming(a, c, now).deadline, a.individual_deadline, 'extension does not extend personal time');
  for (const individual_deadline of [null, undefined, 'invalid']) assert.equal(taskTiming({ ...a, individual_deadline }, c, now).ongoing, false);
  assert.equal(taskTiming(a, { ...c, overall_deadline: 'invalid' }, now).ongoing, false);
  assert.equal(taskTiming(a, null, now).ongoing, false);
  assert.equal(taskTiming({ ...a, started_at: null }, c, now).ongoing, false);
  for (const status of ['ACCEPTED', 'SUBMITTED', 'WITHDRAWN', 'REJECTED']) assert.equal(taskTiming({ ...a, status }, c, now).ongoing, false);
  for (const status of ['DRAFT', 'SUSPENDED', 'ARCHIVED']) assert.equal(taskTiming(a, { ...c, status }, now).ongoing, false);
  assert.equal(taskTiming(a, c, now, { suspended: true }).ongoing, false);
  assert.equal(taskTiming(a, c, now, { submitted: true }).ongoing, false);
  assert.equal(taskTiming({ ...a, status: 'SUBMITTED', individual_deadline: iso(now - 1) }, c, now).evaluable, false, 'no evaluation without a submission');
});

test('dashboards exclude expired and submitted tasks from ongoing/upcoming and use capped evaluation deadlines', { skip }, async () => {
  const f = await workflowFixture(db), other = await workflowFixture(db), now = Date.now();
  const iso = ms => new Date(ms).toISOString(), applied_at = iso(now - 86400000);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'IN_PROGRESS', started_at: iso(now - 86400000), individual_deadline: iso(now + 3600000), applied_at } });
  const expired = newId(), submitted = newId(), capped = newId();
  const baseChallenge = await db.collection('challenges').findOne({ _id: f.challenge });
  const expiredChallenge = newId(), submittedChallenge = newId();
  await db.collection('challenges').insertMany([expiredChallenge, submittedChallenge].map(_id => ({ ...baseChallenge, _id })));
  await db.collection('applications').insertMany([
    { _id: expired, student_id: f.student, challenge_id: expiredChallenge, status: 'IN_PROGRESS', started_at: iso(now - 86400000), individual_deadline: iso(now - 3600000), applied_at },
    { _id: submitted, student_id: f.student, challenge_id: submittedChallenge, status: 'SUBMITTED', started_at: iso(now - 86400000), individual_deadline: iso(now + 7200000), applied_at },
    { _id: capped, student_id: f.student, challenge_id: other.challenge, status: 'SUBMITTED', started_at: iso(now - 86400000), individual_deadline: iso(now + 7200000), applied_at },
  ]);
  await db.collection('challenges').updateOne({ _id: other.challenge }, { $set: { company_id: f.company, overall_deadline: iso(now - 1000), status: 'CLOSED' } });
  await db.collection('submissions').insertMany([submitted, capped].map(id => ({ _id: newId(), application_id: id, submitted_at: iso(now - 1000) })));
  const student = await api('/student/dashboard', f.studentCookie);
  assert.equal(student.ongoing, 1); assert.equal(student.completed, 2); assert.equal(student.applied, 4);
  assert.deepEqual(student.upcomingDeadlines.map(a => a.applicationId), [f.application]);
  const company = await api('/company/dashboard', f.companyCookie);
  assert.equal(company.pendingEvaluations, 1);
  assert.deepEqual(company.upcomingDeadlines.map(a => a.applicationId), [f.application]);
  const isolated = await api('/student/dashboard', other.studentCookie);
  assert.equal(isolated.applied, 1); assert.equal(isolated.ongoing, 0);
  assert.equal((await db.collection('applications').findOne({ _id: expired })).status, 'IN_PROGRESS', 'analytics must not mutate historical records');
  await db.collection('challenges').updateMany({ company_id: f.company }, { $set: { status: 'SUSPENDED' } });
  const suspended = await api('/student/dashboard', f.studentCookie);
  assert.equal(suspended.ongoing, 0); assert.deepEqual(suspended.upcomingDeadlines, []);
  assert.equal((await api('/company/dashboard', f.companyCookie)).pendingEvaluations, 0);
});
