import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { APPLICATION_STATUSES } from '../applicationStatus.js';
const { db, api, admin } = await adminHarness();
async function submitted() {
  const f = await workflowFixture(db);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED' } });
  await db.collection('submissions').insertOne({ _id: f.application, application_id: f.application, submitted_at: new Date().toISOString() });
  return f;
}
const open = (f, cookie = f.adminCookie) => api(`/admin/evaluations/${f.application}/open`, { method: 'POST', cookie });

test('GET remains read-only; concurrent first opens transition once with exactly one guarded audit and deduplicated notification', async () => {
  const f = await submitted(), initial = await db.collection('applications').findOne({ _id: f.application });
  assert.equal((await api(`/admin/evaluations/${f.application}`, { cookie: f.adminCookie })).status, 200);
  assert.deepEqual(await db.collection('applications').findOne({ _id: f.application }), initial);
  const results = await Promise.all(Array.from({ length: 10 }, () => open(f)));
  assert.ok(results.every(r => r.status === 200 && r.body.application.status === 'UNDER_REVIEW'), JSON.stringify(results));
  const changed = await db.collection('applications').findOne({ _id: f.application });
  assert.equal(changed.status_revision, 1); assert.equal(changed.status_history.length, 1);
  const notifications = await db.collection('notifications').find({ account_id: f.student, event: 'APPLICATION_STATUS' }).toArray();
  assert.equal(notifications.length, 1); assert.equal(notifications[0]._id, `student:${f.student}:APPLICATION_STATUS:${f.application}:status:1`);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'application.status', resource_id: f.application }), 1);
  for (let i = 0; i < 3; i++) assert.equal((await open(f)).status, 200);
  assert.equal((await api(`/admin/evaluations/${f.application}`, { cookie: f.adminCookie })).status, 200);
  assert.deepEqual(await db.collection('applications').findOne({ _id: f.application }), changed);
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS' }), 1);
});

test('every admin role can open visible work; other assignments stay hidden and non-admins are rejected', async () => {
  for (const role of ['EVALUATOR', 'OSF_ADMIN', 'SUPER_ADMIN']) {
    const u = await admin(role), f = await submitted();
    await db.collection('applications').updateOne({ _id: f.application }, { $set: { assigned_evaluator_id: u.id } });
    assert.equal((await open(f, u.cookie)).body.application.status, 'UNDER_REVIEW');
  }
  const me = await admin('EVALUATOR'), other = await admin('EVALUATOR'), manager = await admin('OSF_ADMIN'), hidden = await submitted();
  await db.collection('applications').updateOne({ _id: hidden.application }, { $set: { assigned_evaluator_id: other.id } });
  assert.equal((await open(hidden, me.cookie)).status, 404);
  assert.equal((await db.collection('applications').findOne({ _id: hidden.application })).status, 'SUBMITTED');
  assert.equal((await open(hidden, manager.cookie)).status, 200);
  for (const cookie of [hidden.companyCookie, hidden.studentCookie]) assert.equal((await open(hidden, cookie)).status, 403);
  assert.equal((await open(hidden, null)).status, 401);
});

test('every non-SUBMITTED status is an unchanged no-op, including applications without delivered work', async () => {
  for (const status of APPLICATION_STATUSES.filter(s => s !== 'SUBMITTED')) {
    const f = await workflowFixture(db);
    await db.collection('applications').updateOne({ _id: f.application }, { $set: { status } });
    const before = await db.collection('applications').findOne({ _id: f.application });
    const result = await open(f); assert.equal(result.status, 200, status); assert.equal(result.body.application.status, status);
    assert.deepEqual(await db.collection('applications').findOne({ _id: f.application }), before);
    assert.equal(await db.collection('audit_logs').countDocuments({ resource_id: f.application }), 0);
    assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student }), 0);
  }
});
