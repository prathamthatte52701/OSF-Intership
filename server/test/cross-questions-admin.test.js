import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';

// §5 Cross-questions screen key actions: "Add or edit questions, extend deadline, mark reviewed."
const { db, api, admin } = await adminHarness();
const future = (ms = 3600000) => new Date(Date.now() + ms).toISOString();
const ask = (f, body, cookie) => api(`/admin/evaluations/${f.application}/questions`, { method: 'POST', cookie: cookie ?? f.adminCookie, body: body ?? { questions: ['How did you test the API?'], responseDeadline: future() } });
const edit = (f, roundId, body, cookie) => api(`/admin/evaluations/${f.application}/questions/${roundId}`, { method: 'PUT', cookie: cookie ?? f.adminCookie, body });
const extend = (f, roundId, responseDeadline, cookie) => api(`/admin/evaluations/${f.application}/questions/${roundId}/deadline`, { method: 'PUT', cookie: cookie ?? f.adminCookie, body: { responseDeadline } });
const markReviewed = (f, roundId, cookie) => api(`/admin/evaluations/${f.application}/questions/${roundId}/reviewed`, { method: 'POST', cookie: cookie ?? f.adminCookie });
const studentQuestions = f => api(`/student/applications/${f.application}/questions`, { cookie: f.studentCookie });

async function underReview() {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: frdWork })).status, 200);
  assert.equal((await api(`/admin/evaluations/${f.application}/open`, { method: 'POST', cookie: f.adminCookie })).status, 200);
  return f;
}

test('an unanswered open round can be edited; the prior state is retained and audited', async () => {
  const f = await underReview();
  const round = (await ask(f)).body.round;
  const res = await edit(f, round.id, { questions: ['Revised question text here.'], responseDeadline: future(7200000) });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.round.questions[0].text, 'Revised question text here.');
  const stored = await db.collection('cross_questions').findOne({ _id: round.id });
  assert.equal(stored.edit_history.length, 1);
  assert.deepEqual(stored.edit_history[0].questions, round.questions);
  const audit = await db.collection('audit_logs').findOne({ action: 'cross_questions.edit', resource_id: f.application });
  assert.deepEqual(audit.previous_value.questions, round.questions);
  assert.equal(audit.new_value.questions[0].text, 'Revised question text here.');
});

test('a round can no longer be edited once the student has started answering', async () => {
  const f = await underReview();
  const round = (await ask(f)).body.round;
  const q = round.questions[0].id;
  assert.equal((await api(`/student/applications/${f.application}/questions/${round.id}`, { method: 'PUT', cookie: f.studentCookie, body: { answers: { [q]: 'My answer.' } } })).status, 200);
  const res = await edit(f, round.id, { questions: ['Too late to change this now?'], responseDeadline: future() });
  assert.equal(res.status, 409);
  const stored = await db.collection('cross_questions').findOne({ _id: round.id });
  assert.deepEqual(stored.questions, round.questions, 'unchanged');
  assert.equal(stored.edit_history ?? undefined, undefined);
});

test('a round can no longer be edited once its deadline has passed or OSF has moved on', async () => {
  const f = await underReview();
  const round = (await ask(f)).body.round;
  await db.collection('cross_questions').updateOne({ _id: round.id }, { $set: { response_deadline: new Date(Date.now() - 1000).toISOString() } });
  assert.equal((await edit(f, round.id, { questions: ['x'.repeat(10)], responseDeadline: future() })).status, 409, 'deadline passed');
  await db.collection('cross_questions').updateOne({ _id: round.id }, { $set: { response_deadline: future() } });
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'UNDER_REVIEW' } });
  assert.equal((await edit(f, round.id, { questions: ['x'.repeat(10)], responseDeadline: future() })).status, 409, 'no longer CROSS_QUESTIONING');
});

test('a deadline extension is forward-only, and works both before and after the student has answered', async () => {
  const f = await underReview();
  const round = (await ask(f)).body.round;
  assert.equal((await extend(f, round.id, new Date(Date.now() - 1000).toISOString())).status, 400, 'in the past');
  assert.equal((await extend(f, round.id, round.responseDeadline)).status, 409, 'not strictly later');
  assert.equal((await extend(f, round.id, new Date(Date.parse(round.responseDeadline) - 1000).toISOString())).status, 409, 'earlier than current');
  const extended = await extend(f, round.id, future(7200000));
  assert.equal(extended.status, 200, extended.text);
  const q = round.questions[0].id;
  assert.equal((await api(`/student/applications/${f.application}/questions/${round.id}`, { method: 'PUT', cookie: f.studentCookie, body: { answers: { [q]: 'Answered before extension.' } } })).status, 200);
  const afterAnswer = await extend(f, round.id, future(2 * 7200000));
  assert.equal(afterAnswer.status, 200, 'extending after an answer is allowed');
  const stored = await db.collection('cross_questions').findOne({ _id: round.id });
  assert.equal(stored.edit_history.length, 2);
  const audits = await db.collection('audit_logs').find({ action: 'cross_questions.extend_deadline', resource_id: f.application }).toArray();
  assert.equal(audits.length, 2);
});

test('marking reviewed is a one-way flag; replaying it writes no duplicate audit', async () => {
  const f = await underReview();
  const round = (await ask(f)).body.round;
  const res = await markReviewed(f, round.id);
  assert.equal(res.status, 200);
  assert.ok(res.body.round.reviewedAt);
  const again = await markReviewed(f, round.id);
  assert.equal(again.status, 200);
  assert.equal(again.body.round.reviewedAt, res.body.round.reviewedAt, 'no change on replay');
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'cross_questions.reviewed', resource_id: f.application }), 1);
});

test('overdue is computed, not stored: unanswered + unreviewed + past deadline + latest round', async () => {
  const f = await underReview();
  const round = (await ask(f)).body.round;
  assert.equal((await studentQuestions(f)).body.rounds[0].overdue, false, 'deadline not yet passed');
  await db.collection('cross_questions').updateOne({ _id: round.id }, { $set: { response_deadline: new Date(Date.now() - 1000).toISOString() } });
  assert.equal((await studentQuestions(f)).body.rounds[0].overdue, true);
  assert.equal((await markReviewed(f, round.id)).body.round.overdue, false, 'reviewed is never overdue');
  const g = await underReview();
  const r2 = (await ask(g)).body.round;
  await db.collection('cross_questions').updateOne({ _id: r2.id }, { $set: { response_deadline: new Date(Date.now() - 1000).toISOString() } });
  const q = r2.questions[0].id;
  assert.equal((await api(`/student/applications/${g.application}/questions/${r2.id}`, { method: 'PUT', cookie: g.studentCookie, body: { answers: { [q]: 'x' } } })).status, 409, 'already past deadline, cannot answer');
});

test('all three new routes are scoped by evaluator visibility and denied to other roles', async () => {
  const f = await underReview(), owner = await admin('EVALUATOR'), other = await admin('EVALUATOR');
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { assigned_evaluator_id: owner.id } });
  const round = (await ask(f, undefined, owner.cookie)).body.round;
  for (const action of [
    () => edit(f, round.id, { questions: ['Visible only to the right evaluator?'], responseDeadline: future() }, other.cookie),
    () => extend(f, round.id, future(7200000), other.cookie),
    () => markReviewed(f, round.id, other.cookie),
  ]) assert.equal((await action()).status, 404, 'hidden from an evaluator not assigned to this one');
  for (const cookie of [f.companyCookie, f.studentCookie]) assert.equal((await extend(f, round.id, future(7200000), cookie)).status, 403);
  assert.equal((await extend(f, round.id, future(7200000), '')).status, 401);
  assert.equal((await extend(f, round.id, future(7200000), owner.cookie)).status, 200, 'the assigned evaluator can act');
});
