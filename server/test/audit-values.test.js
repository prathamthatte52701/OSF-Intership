import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { defaultOsfScore } from '../testSupport/osfScore.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
const { conn, db, api, admin } = await adminHarness();
async function submitted() {
  const f = await workflowFixture(db);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED', candidate_notes: 'COMPANY_PRIVATE_AUDIT_SENTINEL' } });
  await db.collection('submissions').insertOne({ _id: f.application, application_id: f.application, submitted_at: new Date().toISOString() });
  return f;
}
const move = (f, status) => api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status } });

test('score audits retain old and new weighted total/outcome without copying protected notes', async () => {
  const f = await submitted();
  for (const [marks, outcome] of [[[8, 7, 9], 'RECOMMEND_SHORTLIST'], [[9, 9, 9], 'NEEDS_CLARIFICATION']]) {
    assert.equal((await api(`/admin/evaluations/${f.application}`, { method: 'PUT', cookie: f.adminCookie, body: defaultOsfScore(marks, { outcome, internalNotes: 'OSF_PRIVATE_AUDIT_SENTINEL' }) })).status, 200);
  }
  const rows = await db.collection('audit_logs').find({ action: 'osf_evaluation.save', resource_id: f.application }).sort({ score_revision: 1 }).toArray();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].previous_value, null); assert.deepEqual(rows[0].new_value, { total: 80, outcome: 'RECOMMEND_SHORTLIST' });
  assert.deepEqual(rows[1].previous_value, rows[0].new_value); assert.deepEqual(rows[1].new_value, { total: 90, outcome: 'NEEDS_CLARIFICATION' });
  assert.equal(rows[1].actor_id, f.admin); assert.equal(rows[1].actor_role, 'admin'); assert.ok(Number.isFinite(Date.parse(rows[1].created_at)));
  assert.doesNotMatch(JSON.stringify(rows), /OSF_PRIVATE_AUDIT_SENTINEL|COMPANY_PRIVATE_AUDIT_SENTINEL/);
});

test('lifecycle, answers, disclosure, privacy decisions and account changes record actual old/new state', async () => {
  const f = await submitted();
  assert.equal((await move(f, 'UNDER_REVIEW')).status, 200);
  const transition = await db.collection('audit_logs').findOne({ resource_id: f.application, action: 'application.status' });
  assert.equal(transition.previous_value.status, 'SUBMITTED'); assert.equal(transition.new_value.status, 'UNDER_REVIEW'); assert.equal(transition.from, 'SUBMITTED');
  const asked = await api(`/admin/evaluations/${f.application}/questions`, { method: 'POST', cookie: f.adminCookie, body: { questions: ['Explain your implementation.'], responseDeadline: new Date(Date.now() + 3600000).toISOString() } });
  assert.equal(asked.status, 201);
  const round = asked.body.round;
  assert.equal((await api(`/student/applications/${f.application}/questions/${round.id}`, { method: 'PUT', cookie: f.studentCookie, body: { answers: { [round.questions[0].id]: 'PRIVATE_ANSWER_AUDIT_SENTINEL' } } })).status, 200);
  const answer = await db.collection('audit_logs').findOne({ resource_id: f.application, action: 'cross_questions.answer' });
  assert.equal(answer.previous_value.answer_revision, 0); assert.equal(answer.new_value.answer_revision, 1); assert.doesNotMatch(JSON.stringify(answer), /PRIVATE_ANSWER_AUDIT_SENTINEL/);
  for (const status of ['SHORTLISTED', 'PENDING_COMPANY_EVALUATION']) assert.equal((await move(f, status)).status, 200);
  assert.equal((await api(`/admin/applications/${f.application}/company-stage`, { method: 'POST', cookie: f.adminCookie, body: { companyDisclosed: true } })).status, 200);
  const stage = await db.collection('audit_logs').findOne({ resource_id: f.application, action: 'company_stage.update' }); assert.equal(stage.previous_value.company_disclosed, null); assert.equal(stage.new_value.company_disclosed, true);
  assert.equal((await move(f, 'SELECTED')).status, 200);
  const request = await api('/company/private-data-requests', { method: 'POST', cookie: f.companyCookie, body: { studentId: f.student, fields: ['email'], reason: 'Contact the selected candidate.' } }); assert.equal(request.status, 201, request.text);
  const id = request.body.request.id;
  assert.equal((await api(`/admin/private-data-requests/${id}/request-consent`, { method: 'POST', cookie: f.adminCookie })).status, 200);
  assert.equal((await api(`/student/private-data-requests/${id}/consent`, { method: 'POST', cookie: f.studentCookie, body: { accept: true } })).status, 200);
  assert.equal((await api(`/admin/private-data-requests/${id}/approve`, { method: 'POST', cookie: f.adminCookie })).status, 200);
  assert.equal((await api(`/student/private-data-requests/${id}/withdraw`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  const withdrawal = await db.collection('audit_logs').findOne({ resource_id: id, action: 'privacy.withdraw' });
  assert.deepEqual(withdrawal.previous_value, { status: 'APPROVED', pending: false, grant_active: true }); assert.deepEqual(withdrawal.new_value, { status: 'WITHDRAWN', pending: false, grant_active: false });
  assert.equal((await api(`/admin/students/${f.account}/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'SUSPENDED', reason: 'Account review' } })).status, 200);
  const account = await db.collection('audit_logs').findOne({ resource_id: f.account, action: 'student.status' }); assert.deepEqual(account.previous_value, { account_status: 'ACTIVE' }); assert.deepEqual(account.new_value, { account_status: 'SUSPENDED' });
  assert.equal((await api(`/admin/companies/${f.company}/approval`, { method: 'POST', cookie: f.adminCookie, body: { status: 'SUSPENDED', reason: 'Company review' } })).status, 200);
  const approval = await db.collection('audit_logs').findOne({ resource_id: f.company, action: 'company.approval' }); assert.equal(approval.previous_value.approval_status, 'APPROVED'); assert.equal(approval.new_value.approval_status, 'SUSPENDED');
  assert.doesNotMatch(JSON.stringify(await db.collection('audit_logs').find({}).toArray()), /COMPANY_PRIVATE_AUDIT_SENTINEL|PRIVATE_ANSWER_AUDIT_SENTINEL/);
});

test('reserved audit fields cannot be overridden, legacy rows stay readable and no role can edit/delete entries', async () => {
  const g = createGovernanceRepo(conn), boss = await admin(), evaluator = await admin('EVALUATOR');
  await g.audit({ id: boss.id, role: 'admin' }, 'reserved.identity', 'actual-resource', { _id: 'forged', actor_id: 'forged', actor_role: 'company', action: 'forged', resource_id: 'forged', created_at: 'forged', previous_value: { status: 'OLD' }, new_value: { status: 'NEW' } });
  const row = await db.collection('audit_logs').findOne({ action: 'reserved.identity' }); assert.ok(row); assert.notEqual(row._id, 'forged'); assert.equal(row.actor_id, boss.id); assert.equal(row.actor_role, 'admin'); assert.equal(row.resource_id, 'actual-resource'); assert.ok(Number.isFinite(Date.parse(row.created_at)));
  const legacy = { _id: 'legacy-audit-values', actor_id: boss.id, actor_role: 'admin', action: 'legacy.event', resource_id: 'legacy-resource', created_at: new Date().toISOString() };
  await db.collection('audit_logs').insertOne(legacy);
  for (const u of [boss, evaluator]) {
    const list = await api('/admin/audit-logs', { cookie: u.cookie }); assert.equal(list.status, 200); assert.deepEqual(list.body.entries.find(e => e._id === legacy._id), legacy);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal((await api(`/admin/audit-logs/${legacy._id}`, { method, cookie: u.cookie, body: { action: 'changed' } })).status, 404);
  }
  assert.deepEqual(await db.collection('audit_logs').findOne({ _id: legacy._id }), legacy);
});
