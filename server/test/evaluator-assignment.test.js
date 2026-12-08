import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { createWorkflowRepo } from '../repositories/mongo/workflow.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
const { conn, db, api, admin } = await adminHarness();
const assign = (id, assignedEvaluatorId, cookie) => api(`/admin/evaluations/${id}/assignee`, { method: 'PUT', cookie, body: { assignedEvaluatorId } });

test('OSF Admin+ assign any active admin role, unassign, expose names and filter the queue; Evaluators cannot assign', async () => {
  const f = await workflowFixture(db), manager = await admin('OSF_ADMIN'), evaluator = await admin('EVALUATOR');
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED' } });
  await db.collection('submissions').insertOne({ _id: f.application, application_id: f.application, submitted_at: new Date().toISOString() });
  assert.equal((await assign(f.application, null, evaluator.cookie)).status, 403);
  assert.equal((await api('/admin/evaluations/assign', { method: 'POST', cookie: evaluator.cookie, body: { applicationIds: [f.application], assignedEvaluatorId: null } })).status, 403);
  assert.equal((await api(`/admin/evaluations/${f.application}`, { cookie: manager.cookie })).body.assignedEvaluator, null);
  for (const role of ['EVALUATOR', 'OSF_ADMIN', 'SUPER_ADMIN']) {
    const target = await admin(role), result = await assign(f.application, target.id, manager.cookie);
    assert.equal(result.status, 200, result.text);
    const expected = { id: target.id, name: `Admin ${target.id}` };
    assert.deepEqual(result.body.applications[0].assignedEvaluator, expected);
    assert.deepEqual((await api(`/admin/evaluations/${f.application}`, { cookie: manager.cookie })).body.assignedEvaluator, expected);
    const list = await api(`/admin/evaluations?challengeId=${f.challenge}&evaluatorId=${target.id}`, { cookie: manager.cookie });
    assert.equal(list.body.total, 1); assert.deepEqual(list.body.evaluations[0].assignedEvaluator, expected);
  }
  assert.equal((await assign(f.application, null, manager.cookie)).status, 200);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).assigned_evaluator_id, null);
  assert.equal((await api(`/admin/evaluations?challengeId=${f.challenge}&evaluatorId=unassigned`, { cookie: manager.cookie })).body.total, 1);
  const events = await db.collection('audit_logs').find({ action: 'application.assign_evaluator', resource_id: f.application }).toArray();
  assert.equal(events.length, 4); assert.equal(events[0].previous_value.assigned_evaluator_id, null); assert.equal(events.at(-1).new_value.assigned_evaluator_id, null);
});

test('bulk assignment is atomic, rejects inactive/invalid assignees and new applications default to null', async () => {
  const manager = await admin(), target = await admin('EVALUATOR'), inactive = await admin('EVALUATOR', 'INACTIVE');
  const a = await workflowFixture(db), b = await workflowFixture(db);
  const bulk = (ids, who) => api('/admin/evaluations/assign', { method: 'POST', cookie: manager.cookie, body: { applicationIds: ids, assignedEvaluatorId: who } });
  assert.equal((await bulk([a.application, b.application], inactive.id)).status, 409);
  assert.equal((await bulk([a.application, 'missing'], target.id)).status, 404);
  assert.equal((await db.collection('applications').findOne({ _id: a.application })).assigned_evaluator_id ?? null, null);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'application.assign_evaluator', resource_id: a.application }), 0);
  assert.equal((await bulk([a.application, b.application], target.id)).status, 200);
  assert.equal(await db.collection('applications').countDocuments({ _id: { $in: [a.application, b.application] }, assigned_evaluator_id: target.id }), 2);
  assert.equal((await bulk([a.application, a.application], target.id)).status, 400);
  assert.equal((await assign(a.application, 'missing', manager.cookie)).status, 409);
  await db.collection('applications').deleteOne({ _id: b.application });
  await db.collection('challenges').updateOne({ _id: b.challenge }, { $set: { accepted_count: 0 } });
  const created = await createWorkflowRepo(conn, createGovernanceRepo(conn)).accept(b.challenge, b.student);
  assert.equal(created.assigned_evaluator_id, null);
});
