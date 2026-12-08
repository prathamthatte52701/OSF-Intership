import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
import { newId, newSecret, sha256 } from '../security.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'shortlisting-test-only-secret-32chars-xx';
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

// One challenge with `n` students whose work is submitted and under OSF review.
async function cohort(n, { size } = {}) {
  const f = await workflowFixture(db);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { candidate_count: 100, ...(size ? { shortlist_size: size } : {}) } });
  const people = [{ student: f.student, cookie: f.studentCookie, application: f.application }];
  for (let i = 1; i < n; i++) {
    const account = newId(), student = newId(), application = newId(), token = newSecret();
    await db.collection('student_users').insertOne({ _id: account, email: `${account}@example.test`, email_verified: 1, account_status: 'ACTIVE' });
    await db.collection('students').insertOne({ _id: student, account_id: account, full_name: `Cohort Student ${i}` });
    await db.collection('student_sessions').insertOne({ _id: newId(), student_user_id: account, token_hash: sha256(token), expires_at: Date.now() + 3600000 });
    await db.collection('applications').insertOne({ _id: application, challenge_id: f.challenge, student_id: student, status: 'ACCEPTED', applied_at: new Date().toISOString(), started_at: null, individual_deadline: null });
    people.push({ student, cookie: `osf_student_session=${token}`, application });
  }
  for (const p of people) {
    assert.equal((await api(`/student/applications/${p.application}/start`, { method: 'POST', cookie: p.cookie })).status, 200);
    assert.equal((await api(`/student/applications/${p.application}/submission`, { method: 'PUT', cookie: p.cookie, body: frdWork })).status, 200);
    assert.equal((await api(`/admin/applications/${p.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'UNDER_REVIEW' } })).status, 200);
  }
  return { ...f, people, ids: people.map(p => p.application) };
}
const decide = (f, body, cookie = f.adminCookie) => api(`/admin/challenges/${f.challenge}/shortlist`, { method: 'POST', cookie, body });
const statuses = async f => Object.fromEntries((await db.collection('applications').find({ _id: { $in: f.ids } }).toArray()).map(a => [a._id, a.status]));
const notes = async (f, id) => db.collection('notifications').find({ event: 'APPLICATION_STATUS', resource_id: { $regex: `^${id}:` }, message: /shortlist|company evaluation/i }).toArray();

test('shortlist size is a challenge setting defaulting to 10, editable by the company and validated', { skip }, async () => {
  const f = await workflowFixture(db);
  const { challengeInput } = await import('../workflowRules.js');
  const c = await db.collection('challenges').findOne({ _id: f.challenge });
  assert.equal(challengeInput({ expectedDeliverables: 'Repository.' }, c).shortlist_size, 10);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: challengeInput({ expectedDeliverables: 'Repository.' }, c) });
  const edit = await api(`/company/challenges/${f.challenge}`, { method: 'PUT', cookie: f.companyCookie, body: { shortlistSize: 3 } });
  assert.equal(edit.status, 200); assert.equal(edit.body.challenge.shortlistSize, 3);
  for (const bad of [0, 1001, 2.5, '3']) assert.equal((await api(`/company/challenges/${f.challenge}`, { method: 'PUT', cookie: f.companyCookie, body: { shortlistSize: bad } })).status, 400, String(bad));
  assert.equal((await api(`/challenges/${f.challenge}`)).body.challenge.shortlistSize, 3);
});

test('one explicit decision shortlists and declines in one transaction with exactly one notification each', { skip }, async () => {
  const f = await cohort(4, { size: 2 });
  const [a, b, c, d] = f.ids;
  const res = await decide(f, { shortlisted: [a, b], notShortlisted: [c] });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(await statuses(f), { [a]: 'SHORTLISTED', [b]: 'SHORTLISTED', [c]: 'NOT_SHORTLISTED', [d]: 'UNDER_REVIEW' });
  for (const id of [a, b]) { const n = await notes(f, id); assert.equal(n.length, 1); assert.match(n[0].message, /forwarded to the company/); }
  assert.equal((await notes(f, c)).length, 1);
  assert.equal((await notes(f, d)).length, 0);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'shortlist.decide', resource_id: f.challenge }), 1);
  const view = await api(`/admin/challenges/${f.challenge}/shortlist`, { cookie: f.adminCookie });
  assert.equal(view.status, 200); assert.equal(view.body.challenge.shortlistSize, 2); assert.equal(view.body.shortlistedCount, 2);
  const again = await decide(f, { shortlisted: [a, b], notShortlisted: [c] });
  assert.equal(again.status, 200, 'replaying the same decision is harmless');
  for (const id of [a, b, c]) assert.equal((await notes(f, id)).length, 1, 'no duplicate notifications');
});

test('the configured limit is enforced, including across decisions and single status moves', { skip }, async () => {
  const f = await cohort(3, { size: 2 });
  const [a, b, c] = f.ids;
  const over = await decide(f, { shortlisted: [a, b, c] });
  assert.equal(over.status, 409); assert.match(over.body.error, /2/);
  assert.deepEqual(Object.values(await statuses(f)), ['UNDER_REVIEW', 'UNDER_REVIEW', 'UNDER_REVIEW']);
  assert.equal((await decide(f, { shortlisted: [a, b] })).status, 200);
  assert.equal((await decide(f, { shortlisted: [c] })).status, 409, 'limit counts earlier decisions');
  assert.equal((await api(`/admin/applications/${c}/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'SHORTLISTED' } })).status, 409, 'the single status path respects the limit too');
  const g = await cohort(1);
  assert.equal((await api(`/admin/challenges/${g.challenge}/shortlist`, { cookie: g.adminCookie })).body.challenge.shortlistSize, 10, 'default 10');
});

test('validation and state: wrong challenge, duplicates, empty, not under review are refused; only admins decide', { skip }, async () => {
  const f = await cohort(2), other = await cohort(1);
  const [a, b] = f.ids;
  for (const body of [{}, { shortlisted: [], notShortlisted: [] }, { shortlisted: [a], notShortlisted: [a] }, { shortlisted: 'x' }, { shortlisted: [other.ids[0]] }]) {
    const res = await decide(f, body);
    assert.ok([400, 409].includes(res.status), JSON.stringify(body)); assert.notEqual(res.status, 200);
  }
  await db.collection('applications').updateOne({ _id: b }, { $set: { status: 'SUBMITTED' } });
  assert.equal((await decide(f, { shortlisted: [b] })).status, 409, 'must be under OSF review first');
  for (const cookie of [f.companyCookie, f.people[0].cookie]) { const res = await decide(f, { shortlisted: [a] }, cookie); assert.equal(res.status, 403); assert.equal(res.body.code, 'PERMISSION_DENIED'); }
  assert.equal((await decide(f, { shortlisted: [a] }, null)).status, 401);
  assert.equal((await statuses(f))[a], 'UNDER_REVIEW');
});

test('a failure part-way rolls the whole decision back', { skip }, async () => {
  const f = await cohort(3);
  const { decideShortlist } = await import('../shortlist.js');
  const { createGovernanceRepo } = await import('../repositories/mongo/governance.js');
  const g = createGovernanceRepo(mongo); let calls = 0;
  const failing = { ...g, notify: async (...args) => { if (++calls === 2) throw new Error('injected notification failure'); return g.notify(...args); } };
  await assert.rejects(decideShortlist({ db, g: failing }, f.challenge, { shortlisted: f.ids.slice(0, 2), notShortlisted: [f.ids[2]] }, { role: 'admin', id: f.admin }), /injected/);
  assert.deepEqual(Object.values(await statuses(f)), ['UNDER_REVIEW', 'UNDER_REVIEW', 'UNDER_REVIEW']);
  for (const id of f.ids) assert.equal((await notes(f, id)).length, 0);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'shortlist.decide', resource_id: f.challenge }), 0);
});

test('nothing is ever shortlisted automatically: submissions, scores and reads change no status', { skip }, async () => {
  const f = await cohort(2);
  for (const id of f.ids) assert.equal((await api(`/admin/evaluations/${id}`, { method: 'PUT', cookie: f.adminCookie, body: { solutionQuality: 10, relevance: 10, studentContribution: 10, outcome: 'RECOMMEND_SHORTLIST' } })).status, 200);
  await db.collection('skill_assessment_attempts').insertOne({ _id: newId(), student_id: f.student, assessment_id: newId(), status: 'REVIEWED', review_status: 'REVIEWED', manual_score: 100 });
  for (const path of ['/admin/evaluations', `/admin/evaluations/${f.ids[0]}`, `/admin/challenges/${f.challenge}/shortlist`, '/admin/dashboard', '/admin/applications']) await api(path, { cookie: f.adminCookie });
  await api('/student/applications', { cookie: f.people[0].cookie });
  await api(`/company/challenges/${f.challenge}/applications`, { cookie: f.companyCookie });
  assert.deepEqual(Object.values(await statuses(f)), ['UNDER_REVIEW', 'UNDER_REVIEW']);
});
