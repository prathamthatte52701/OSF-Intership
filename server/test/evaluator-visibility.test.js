import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
const { db, api, admin } = await adminHarness();
const scores = { solutionQuality: 8, relevance: 7, studentContribution: 9, outcome: 'RECOMMEND_SHORTLIST' };
const questions = { questions: ['Explain how your solution works.'], responseDeadline: new Date(Date.now() + 3600000).toISOString() };
async function submission() {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  const file = await api(`/student/applications/${f.application}/file`, { method: 'PUT', cookie: f.studentCookie, rawBody: 'Private submission document.', headers: { 'content-type': 'text/plain', 'x-file-name': 'work.txt' } });
  assert.equal(file.status, 201, file.text);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: { ...frdWork, fileReference: file.body.file.id } })).status, 200);
  return f;
}

test('Evaluator queries include own/null/missing assignments, hide other assignments and count before paging', async () => {
  const me = await admin('EVALUATOR'), other = await admin('EVALUATOR'), manager = await admin('OSF_ADMIN'), boss = await admin();
  const fixtures = [];
  for (let i = 0; i < 4; i++) fixtures.push(await submission());
  const challenge = fixtures[0].challenge;
  for (let i = 0; i < fixtures.length; i++) {
    const patch = { challenge_id: challenge, ...(i === 1 ? { assigned_evaluator_id: null } : i === 2 ? { assigned_evaluator_id: me.id } : i === 3 ? { assigned_evaluator_id: other.id } : {}) };
    await db.collection('applications').updateOne({ _id: fixtures[i].application }, { $set: patch });
  }
  const visible = new Set(fixtures.slice(0, 3).map(f => f.application)), hidden = fixtures[3].application;
  for (const kind of ['evaluations', 'applications']) {
    const seen = [];
    for (const page of [1, 2, 3, 4]) {
      const result = await api(`/admin/${kind}?challengeId=${challenge}&limit=1&page=${page}`, { cookie: me.cookie });
      assert.equal(result.status, 200); assert.equal(result.body.total, 3);
      seen.push(...result.body[kind].map(row => row.id));
    }
    assert.deepEqual(new Set(seen), visible); assert.equal(seen.length, 3);
    assert.equal((await api(`/admin/${kind}/${hidden}`, { cookie: me.cookie })).status, 404);
    for (const u of [manager, boss]) {
      assert.equal((await api(`/admin/${kind}?challengeId=${challenge}`, { cookie: u.cookie })).body.total, 4);
      assert.equal((await api(`/admin/${kind}/${hidden}`, { cookie: u.cookie })).status, 200);
    }
  }
  assert.equal((await api(`/admin/evaluations?challengeId=${challenge}&evaluatorId=${other.id}`, { cookie: me.cookie })).body.total, 0, 'a filter cannot widen visibility');
  for (const id of visible) assert.equal((await api(`/admin/evaluations/${id}/file`, { cookie: me.cookie })).status, 200);
  assert.equal((await api(`/admin/evaluations/${hidden}/file`, { cookie: me.cookie })).status, 404);
  assert.equal((await api(`/admin/evaluations/${hidden}/file`, { cookie: manager.cookie })).status, 200);
});

test('Evaluator cannot score, ask questions or use the status/shortlist paths to bypass another assignment', async () => {
  const me = await admin('EVALUATOR'), other = await admin('EVALUATOR'), manager = await admin('OSF_ADMIN');
  const own = await submission(), hidden = await submission();
  await db.collection('applications').updateOne({ _id: own.application }, { $set: { assigned_evaluator_id: me.id } });
  await db.collection('applications').updateOne({ _id: hidden.application }, { $set: { assigned_evaluator_id: other.id } });
  assert.equal((await api(`/admin/evaluations/${hidden.application}`, { method: 'PUT', cookie: me.cookie, body: scores })).status, 404);
  assert.equal((await api(`/admin/applications/${hidden.application}/status`, { method: 'POST', cookie: me.cookie, body: { status: 'UNDER_REVIEW' } })).status, 404);
  await db.collection('applications').updateOne({ _id: hidden.application }, { $set: { status: 'UNDER_REVIEW' } });
  assert.equal((await api(`/admin/evaluations/${hidden.application}/questions`, { method: 'POST', cookie: me.cookie, body: questions })).status, 404);
  assert.equal((await api(`/admin/challenges/${hidden.challenge}/shortlist`, { cookie: me.cookie })).body.candidates.length, 0);
  assert.equal(await db.collection('osf_evaluations').countDocuments({ application_id: hidden.application }), 0);
  assert.equal(await db.collection('cross_questions').countDocuments({ application_id: hidden.application }), 0);
  assert.equal((await api(`/admin/evaluations/${own.application}`, { method: 'PUT', cookie: me.cookie, body: scores })).status, 200);
  assert.equal((await api(`/admin/applications/${own.application}/status`, { method: 'POST', cookie: me.cookie, body: { status: 'UNDER_REVIEW' } })).status, 200);
  assert.equal((await api(`/admin/evaluations/${own.application}/questions`, { method: 'POST', cookie: me.cookie, body: questions })).status, 201);
  assert.equal((await api(`/admin/evaluations/${hidden.application}`, { method: 'PUT', cookie: manager.cookie, body: scores })).status, 200);
  assert.equal((await api(`/admin/evaluations/${hidden.application}/questions`, { method: 'POST', cookie: manager.cookie, body: questions })).status, 201);
});
