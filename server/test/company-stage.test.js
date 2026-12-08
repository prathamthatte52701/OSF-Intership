import { osfScoreDocument } from '../testSupport/osfScore.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'company-stage-test-only-secret-32chars-x';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
async function api(path, { method = 'GET', cookie, body } = {}) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await res.text();
  let parsed = null; try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: res.status, body: parsed, text };
}
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });

const move = (f, status) => api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status } });
async function reach(statuses) {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: frdWork })).status, 200);
  for (const s of statuses) assert.equal((await move(f, s)).status, 200, s);
  return f;
}
const toCompany = ['UNDER_REVIEW', 'SHORTLISTED', 'PENDING_COMPANY_EVALUATION'];
const stage = (f, body, cookie = f.adminCookie) => api(`/admin/applications/${f.application}/company-stage`, { method: 'POST', cookie, body });
const mine = async f => (await api('/student/applications', { cookie: f.studentCookie })).body.applications.find(a => a.id === f.application);

test('only shortlisted students enter the company stage, by any route', { skip }, async () => {
  for (const path of [['UNDER_REVIEW'], ['UNDER_REVIEW', 'NOT_SHORTLISTED'], ['UNDER_REVIEW', 'CROSS_QUESTIONING'], []]) {
    const f = await reach(path);
    for (const s of ['PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'SELECTED']) assert.equal((await move(f, s)).status, 409, `${path.at(-1) || 'SUBMITTED'} -> ${s}`);
    assert.equal((await stage(f, { companyDisclosed: true })).status, 409, 'company-stage settings need the company stage');
    assert.equal((await mine(f)).companyEvaluation, null);
  }
});

test('each company-stage status shows on the student dashboard and notifies exactly once', { skip }, async () => {
  const f = await reach(toCompany);
  const count = () => db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS', resource_id: { $regex: `^${f.application}:` } });
  let before = await count();
  assert.equal((await mine(f)).companyEvaluation.status, 'PENDING_COMPANY_EVALUATION');
  for (const s of ['UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED']) {
    assert.equal((await move(f, s)).status, 200);
    assert.equal(await count(), ++before, s);
    assert.equal((await mine(f)).companyEvaluation.status, s);
  }
  const g = await reach([...toCompany, 'NOT_SELECTED']);
  assert.equal((await mine(g)).companyEvaluation.status, 'NOT_SELECTED');
  assert.equal((await move(g, 'SELECTED')).status, 409, 'final outcomes are final');
});

test('company name stays hidden until OSF authorises disclosure, checked on the real response', { skip }, async () => {
  const f = await reach(toCompany);
  let ce = (await mine(f)).companyEvaluation;
  assert.equal(ce.companyDisclosed, false); assert.equal(ce.companyName, null);
  const raw = (await api('/student/applications', { cookie: f.studentCookie })).body.applications.find(a => a.id === f.application);
  assert.ok(!JSON.stringify(raw.companyEvaluation).includes('Workflow Company'));
  const on = await stage(f, { companyDisclosed: true });
  assert.equal(on.status, 200);
  ce = (await mine(f)).companyEvaluation;
  assert.equal(ce.companyDisclosed, true); assert.equal(ce.companyName, 'Workflow Company');
  const disclosed = () => db.collection('notifications').countDocuments({ account_id: f.student, event: 'COMPANY_DISCLOSED', resource_id: { $regex: `^${f.application}` } });
  assert.equal(await disclosed(), 1);
  assert.equal((await stage(f, { companyDisclosed: true })).status, 200);
  assert.equal(await disclosed(), 1, 'repeating the same setting does not notify again');
  assert.equal((await stage(f, { companyDisclosed: false })).status, 200);
  assert.equal((await mine(f)).companyEvaluation.companyName, null, 'OSF can withdraw disclosure');
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'company_stage.update', resource_id: f.application }), 3);
  const both = await Promise.all([stage(f, { companyDisclosed: true }), stage(f, { companyDisclosed: true })]);
  assert.ok(both.every(r => r.status === 200));
  assert.equal(await disclosed(), 2, 'one notification per real change, even when concurrent');
});

test('discussion and opportunity details reach the student at the right stage; inputs are validated', { skip }, async () => {
  const f = await reach([...toCompany, 'FURTHER_DISCUSSION_REQUIRED']);
  assert.equal((await stage(f, { discussionDetails: 'Interview on Monday 10:00 with the engineering lead.' })).status, 200);
  assert.equal((await mine(f)).companyEvaluation.discussion, 'Interview on Monday 10:00 with the engineering lead.');
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, event: 'COMPANY_DISCUSSION' }), 1);
  assert.equal((await stage(f, { opportunityDetails: 'Paid internship, 6 months, remote.' })).status, 200);
  assert.equal((await mine(f)).companyEvaluation.opportunity, null, 'opportunity details show only once selected');
  assert.equal((await move(f, 'SELECTED')).status, 200);
  assert.equal((await mine(f)).companyEvaluation.opportunity, 'Paid internship, 6 months, remote.');
  for (const body of [{}, { companyDisclosed: 'yes' }, { discussionDetails: 'x'.repeat(2001) }, { opportunityDetails: 42 }, { unknown: true }]) assert.equal((await stage(f, body)).status, 400, JSON.stringify(body).slice(0, 60));
});

test('the company cannot change any outcome or score; only admins manage the company stage', { skip }, async () => {
  const f = await reach(toCompany);
  for (const [path, method, body] of [[`/company/applications/${f.application}/decision`, 'POST', { outcome: 'SELECTED' }], [`/company/applications/${f.application}/evaluation`, 'PUT', { scores: [] }], [`/company/applications/${f.application}/evaluation/publish`, 'POST', { scores: [] }]]) {
    const res = await api(path, { method, cookie: f.companyCookie, body });
    assert.equal(res.status, 403, path); assert.equal(res.body.code, 'PERMISSION_DENIED');
  }
  for (const cookie of [f.companyCookie, f.studentCookie]) { const res = await stage(f, { companyDisclosed: true }, cookie); assert.equal(res.status, 403); assert.equal(res.body.code, 'PERMISSION_DENIED'); }
  assert.equal((await stage(f, { companyDisclosed: true }, null)).status, 401);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).company_disclosed ?? false, false);
  const view = await api(`/company/applications/${f.application}`, { cookie: f.companyCookie });
  assert.equal(view.status, 200); assert.equal(view.body.application.status, 'PENDING_COMPANY_EVALUATION', 'the company can follow the status OSF records');
});

test('privacy: company notes never reach student or admin views; OSF data never reaches the company', { skip }, async () => {
  const f = await reach(toCompany);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { candidate_notes: 'COMPANY CANDIDATE 4410' } });
  await db.collection('evaluations').insertOne({ _id: `ce-${f.application}`, application_id: f.application, challenge_id: f.challenge, company_id: f.company, internal_notes: 'COMPANY PRIVATE 4411', scores: [], publication_status: 'DRAFT' });
  await db.collection('osf_evaluations').insertOne({ _id: f.application, application_id: f.application, challenge_id: f.challenge, ...osfScoreDocument([9, 9, 9], 90), internal_notes: 'OSF INTERNAL 4412', outcome: 'RECOMMEND_SHORTLIST' });
  assert.equal((await stage(f, { companyDisclosed: true, discussionDetails: 'Short call next week.' })).status, 200);
  for (const path of ['/student/applications', `/student/applications/${f.application}/submission`, '/student/notifications', '/student/dashboard']) {
    const res = await api(path, { cookie: f.studentCookie });
    assert.doesNotMatch(res.text, /COMPANY CANDIDATE 4410|COMPANY PRIVATE 4411|OSF INTERNAL 4412/, path);
  }
  for (const path of [`/admin/applications/${f.application}`, `/admin/evaluations/${f.application}`, '/admin/applications']) {
    const res = await api(path, { cookie: f.adminCookie });
    assert.doesNotMatch(res.text, /COMPANY CANDIDATE 4410|COMPANY PRIVATE 4411/, path);
  }
  for (const path of [`/company/challenges/${f.challenge}/applications`, `/company/applications/${f.application}`, `/company/applications/${f.application}/submission`, '/company/notifications', '/company/dashboard']) {
    const res = await api(path, { cookie: f.companyCookie });
    assert.doesNotMatch(res.text, /OSF INTERNAL 4412|solution_quality|solutionQuality/, path);
  }
});
