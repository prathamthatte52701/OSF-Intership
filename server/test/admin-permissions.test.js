import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
const { db, api, admin } = await adminHarness();

test('Evaluator is denied every higher-role route and OSF Admin cannot close challenges or export reports', async () => {
  const evaluator = await admin('EVALUATOR'), manager = await admin('OSF_ADMIN');
  const restricted = [
    ['GET', '/admin/companies'], ['GET', '/admin/companies/missing'], ['GET', '/admin/companies/missing/logo'], ['POST', '/admin/companies/missing/approval'],
    ['POST', '/admin/companies/missing/challenges/missing/resume'], ['GET', '/admin/students'], ['POST', '/admin/students/missing/status'],
    ['GET', '/admin/private-data-requests'], ...['request-consent', 'approve', 'deny'].map(action => ['POST', `/admin/private-data-requests/missing/${action}`]),
    ['POST', '/admin/challenges/missing/shortlist'], ['POST', '/admin/applications/missing/company-stage'],
  ];
  for (const [method, path] of restricted) {
    const denied = await api(path, { method, cookie: evaluator.cookie }); assert.equal(denied.status, 403, path); assert.equal(denied.body.code, 'PERMISSION_DENIED');
    assert.notEqual((await api(path, { method, cookie: manager.cookie })).status, 403, path);
  }
  for (const [method, path] of [['POST', '/admin/challenges/missing/close'], ['GET', '/admin/export/applications.csv'], ['GET', '/admin/export/challenges.csv']]) {
    for (const u of [evaluator, manager]) assert.equal((await api(path, { method, cookie: u.cookie })).status, 403, path);
  }
  for (const path of ['/admin/companies', '/admin/students', '/admin/private-data-requests']) assert.equal((await api(path, { cookie: manager.cookie })).status, 200, path);
});

test('all three roles read the queue, score and ask questions; only OSF Admin+ changes Top 10 and company statuses', async () => {
  for (const role of ['EVALUATOR', 'OSF_ADMIN', 'SUPER_ADMIN']) {
    const u = await admin(role), f = await workflowFixture(db);
    await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED' } });
    await db.collection('submissions').insertOne({ _id: f.application, application_id: f.application, submitted_at: new Date().toISOString(), submission_code: `OSF-${f.application}` });
    for (const path of ['/admin/auth/session', '/admin/auth/sessions', '/admin/settings', '/admin/dashboard', '/admin/notifications', '/admin/notifications/unread-count', '/admin/challenges', '/admin/applications', `/admin/applications/${f.application}`, '/admin/evaluations', `/admin/evaluations/${f.application}`, `/admin/challenges/${f.challenge}/shortlist`, '/admin/audit-logs']) assert.equal((await api(path, { cookie: u.cookie })).status, 200, `${role} ${path}`);
    assert.equal((await api(`/admin/evaluations/${f.application}`, { method: 'PUT', cookie: u.cookie, body: { solutionQuality: 8, relevance: 7, studentContribution: 9, outcome: 'RECOMMEND_SHORTLIST' } })).status, 200);
    assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: u.cookie, body: { status: 'UNDER_REVIEW' } })).status, 200);
    assert.equal((await api(`/admin/evaluations/${f.application}/questions`, { method: 'POST', cookie: u.cookie, body: { questions: ['Explain your implementation choices.'], responseDeadline: new Date(Date.now() + 3600000).toISOString() } })).status, 201);
    if (role === 'EVALUATOR') {
      for (const status of ['SHORTLISTED', 'NOT_SHORTLISTED', 'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED']) assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: u.cookie, body: { status } })).status, 403, status);
    } else {
      assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: u.cookie, body: { status: 'SHORTLISTED' } })).status, 200);
      assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: u.cookie, body: { status: 'PENDING_COMPANY_EVALUATION' } })).status, 200);
      assert.equal((await api(`/admin/applications/${f.application}/company-stage`, { method: 'POST', cookie: u.cookie, body: { companyDisclosed: true } })).status, 200);
      assert.equal((await api(`/admin/students/${f.account}/status`, { method: 'POST', cookie: u.cookie, body: { status: 'SUSPENDED', reason: 'Account review' } })).status, 200);
      assert.equal((await api(`/admin/companies/${f.company}/approval`, { method: 'POST', cookie: u.cookie, body: { status: 'SUSPENDED', reason: 'Company review' } })).status, 200);
    }
  }
});
