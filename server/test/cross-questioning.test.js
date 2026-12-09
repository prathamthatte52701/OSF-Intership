import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'cross-question-test-only-secret-32chars-x';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
async function api(path, { method = 'GET', cookie, body } = {}) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, text };
}
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });

const later = (h = 48) => new Date(Date.now() + h * 3600000).toISOString();
async function underReview() {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: frdWork })).status, 200);
  assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'UNDER_REVIEW' } })).status, 200);
  return f;
}
const ask = (f, body = { questions: ['How did you test the API?', 'Which part did you find hardest?'], responseDeadline: later() }, cookie = f.adminCookie) => api(`/admin/evaluations/${f.application}/questions`, { method: 'POST', cookie, body });
const mine = (f, cookie = f.studentCookie, id = f.application) => api(`/student/applications/${id}/questions`, { cookie });
const answer = (f, round, answers, cookie = f.studentCookie, id = f.application) => api(`/student/applications/${id}/questions/${round.id}`, { method: 'PUT', cookie, body: { answers } });

test('admin assigns questions: status CROSS_QUESTIONING, one notification linking to the application, one audit', { skip }, async () => {
  const f = await underReview();
  const res = await ask(f);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.round.questions.length, 2);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'CROSS_QUESTIONING');
  const n = await db.collection('notifications').find({ account_id: f.student, event: 'APPLICATION_STATUS', message: /questions/ }).toArray();
  assert.equal(n.length, 1); assert.equal(n[0].destination, `/student/applications/${f.application}`);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'cross_questions.assign', resource_id: f.application }), 1);
  const view = await mine(f);
  assert.equal(view.status, 200);
  assert.equal(view.body.rounds.length, 1);
  const r = view.body.rounds[0];
  assert.deepEqual(r.questions.map(q => q.text), ['How did you test the API?', 'Which part did you find hardest?']);
  assert.equal(r.editable, true); assert.equal(r.submittedAt, null);
  // Item 4 adds overdue (computed) and reviewedAt (one-way flag) to the round shape.
  assert.deepEqual(Object.keys(r).sort(), ['answers', 'editable', 'id', 'overdue', 'questions', 'responseDeadline', 'reviewedAt', 'round', 'submittedAt', 'updatedAt']);
});

test('validation and state: questions 1-10 of 5-2000 chars, future deadline, only from UNDER_REVIEW, one open round', { skip }, async () => {
  const f = await underReview();
  for (const body of [{ questions: [], responseDeadline: later() }, { questions: ['Why?'], responseDeadline: later() }, { questions: Array(11).fill('A valid question?'), responseDeadline: later() }, { questions: ['A valid question?'], responseDeadline: new Date(Date.now() - 1000).toISOString() }, { questions: ['A valid question?'], responseDeadline: 'soon' }, { questions: 'A valid question?', responseDeadline: later() }]) {
    assert.equal((await ask(f, body)).status, 400, JSON.stringify(body).slice(0, 80));
  }
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'UNDER_REVIEW');
  const both = await Promise.all([ask(f), ask(f)]);
  assert.deepEqual(both.map(r => r.status).sort(), [201, 409], 'concurrent assignment creates one round');
  assert.equal(await db.collection('cross_questions').countDocuments({ application_id: f.application }), 1);
  const g = await workflowFixture(db);
  assert.equal((await ask(g)).status, 409, 'not under review');
});

test('only admins assign; a student sees only their own questions; no questions means no section', { skip }, async () => {
  const f = await underReview(), g = await underReview();
  for (const cookie of [f.companyCookie, f.studentCookie]) { const res = await ask(f, undefined, cookie); assert.equal(res.status, 403); assert.equal(res.body.code, 'PERMISSION_DENIED'); }
  assert.equal((await ask(f, undefined, null)).status, 401);
  assert.equal((await mine(g)).body.rounds.length, 0, 'a student with no questions gets an empty list');
  assert.equal((await ask(f)).status, 201);
  assert.equal((await mine(f, g.studentCookie)).status, 404, 'another student cannot read them');
  assert.equal((await mine(g)).body.rounds.length, 0);
  assert.equal((await mine(f, f.companyCookie)).status, 401);
  const round = (await mine(f)).body.rounds[0];
  assert.equal((await answer(f, round, { [round.questions[0].id]: 'x' }, g.studentCookie)).status, 404);
  const company = await api(`/company/applications/${f.application}`, { cookie: f.companyCookie });
  assert.doesNotMatch(company.text, /How did you test the API/);
});

test('answers save, survive a reload, stay editable until the deadline, then lock; OSF sees them', { skip }, async () => {
  const f = await underReview();
  await ask(f);
  let round = (await mine(f)).body.rounds[0];
  const [q1, q2] = round.questions.map(q => q.id);
  const missing = await answer(f, round, { [q1]: 'With integration tests.' });
  assert.equal(missing.status, 400); assert.ok(missing.body.fields?.[q2]);
  assert.equal((await answer(f, round, { [q1]: 'With integration tests.', [q2]: 'x'.repeat(5001) })).status, 400);
  assert.equal((await answer(f, round, { [q1]: 'With integration tests.', [q2]: 'Concurrency.', unknown: 'extra' })).status, 400);
  const ok = await answer(f, round, { [q1]: 'With integration tests.', [q2]: 'Concurrency.' });
  assert.equal(ok.status, 200);
  round = (await mine(f)).body.rounds[0];
  assert.equal(round.answers[q1], 'With integration tests.'); assert.ok(round.submittedAt);
  assert.equal(await db.collection('notifications').countDocuments({ role: 'admin', account_id: f.admin, event: 'CROSS_QUESTIONS_ANSWERED', resource_id: { $regex: `^${round.id}:answers:` } }), 1);
  assert.equal((await answer(f, round, { [q1]: 'With integration and unit tests.', [q2]: 'Concurrency.' })).status, 200, 'editable before deadline');
  assert.equal(await db.collection('notifications').countDocuments({ role: 'admin', account_id: f.admin, event: 'CROSS_QUESTIONS_ANSWERED', resource_id: { $regex: `^${round.id}:answers:` } }), 2, 'admins told once per distinct answer revision');
  const detail = await api(`/admin/evaluations/${f.application}`, { cookie: f.adminCookie });
  assert.equal(detail.body.crossQuestions[0].answers[q1], 'With integration and unit tests.');
  await db.collection('cross_questions').updateOne({ _id: round.id }, { $set: { response_deadline: new Date(Date.now() - 1000).toISOString() } });
  const late = await answer(f, round, { [q1]: 'Changed after the deadline.', [q2]: 'Concurrency.' });
  assert.equal(late.status, 409);
  round = (await mine(f)).body.rounds[0];
  assert.equal(round.editable, false); assert.equal(round.answers[q1], 'With integration and unit tests.', 'recorded answers stand');
});

test('a missed deadline leaves answers as they stand and the evaluator can proceed; earlier rounds are retained', { skip }, async () => {
  const f = await underReview();
  await ask(f);
  const first = (await mine(f)).body.rounds[0];
  await db.collection('cross_questions').updateOne({ _id: first.id }, { $set: { response_deadline: new Date(Date.now() - 1000).toISOString() } });
  assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'UNDER_REVIEW' } })).status, 200);
  const second = await ask(f, { questions: ['One more clarification please?'], responseDeadline: later() });
  assert.equal(second.status, 201); assert.equal(second.body.round.round, 2);
  const rounds = (await mine(f)).body.rounds;
  assert.deepEqual(rounds.map(r => [r.round, r.editable]), [[1, false], [2, true]]);
  assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'NOT_SHORTLISTED' } })).status, 200, 'evaluator proceeds without answers');
  const r2 = rounds[1];
  assert.equal((await answer(f, r2, { [r2.questions[0].id]: 'Too late now.' })).status, 409, 'closed once OSF has decided');
});
