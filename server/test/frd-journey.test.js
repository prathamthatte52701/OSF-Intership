import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'frd-journey-test-only-secret-32chars-xxx';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
async function api(path, { method = 'GET', cookie, body } = {}) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });

test('FRD section 12: the whole student journey, with the right status and exactly one notification at every change', { skip }, async () => {
  const f = await workflowFixture(db);
  await db.collection('applications').deleteOne({ _id: f.application });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { accepted_count: 0, shortlist_size: 3 } });
  const S = f.studentCookie, A = f.adminCookie;
  let id = null;
  const mine = async () => (await api('/student/applications', { cookie: S })).body.applications.find(a => a.challengeId === f.challenge);
  const count = () => db.collection('notifications').countDocuments({ role: 'student', account_id: f.student });
  const step = async (label, run, status, notifications = 1) => {
    const before = await count();
    const res = await run();
    assert.ok(res.status >= 200 && res.status < 300, `${label}: ${res.status} ${JSON.stringify(res.body)}`);
    id ||= res.body?.application?.id;
    if (status) assert.equal((await mine()).status, status, label);
    assert.equal(await count(), before + notifications, `${label}: notifications`);
    return res;
  };
  // Access and understand: the challenge is available and explains itself.
  const detail = await api(`/challenges/${f.challenge}`);
  assert.equal(detail.status, 200);
  assert.equal((await api(`/student/challenges/${f.challenge}/eligibility`, { cookie: S })).body.eligible, true);
  await step('accept', () => api(`/student/challenges/${f.challenge}/accept`, { method: 'POST', cookie: S }), 'ACCEPTED');
  await step('start', () => api(`/student/applications/${id}/start`, { method: 'POST', cookie: S }), 'IN_PROGRESS');
  await step('save a draft', () => api(`/student/applications/${id}/draft`, { method: 'PUT', cookie: S, body: { projectTitle: 'Draft title' } }), 'IN_PROGRESS', 0);
  await step('submit', () => api(`/student/applications/${id}/submission`, { method: 'PUT', cookie: S, body: frdWork }), 'SUBMITTED');
  await step('resubmit before review', () => api(`/student/applications/${id}/submission`, { method: 'PUT', cookie: S, body: { ...frdWork, finalResults: 'Improved results.' } }), 'SUBMITTED', 0);
  await step('OSF review starts', () => api(`/admin/applications/${id}/status`, { method: 'POST', cookie: A, body: { status: 'UNDER_REVIEW' } }), 'UNDER_REVIEW');
  const asked = await step('OSF asks questions', () => api(`/admin/evaluations/${id}/questions`, { method: 'POST', cookie: A, body: { questions: ['How did you validate input?'], responseDeadline: new Date(Date.now() + 86400000).toISOString() } }), 'CROSS_QUESTIONING');
  const round = asked.body.round;
  await step('student answers', () => api(`/student/applications/${id}/questions/${round.id}`, { method: 'PUT', cookie: S, body: { answers: { [round.questions[0].id]: 'Server-side checks on every field.' } } }), 'CROSS_QUESTIONING', 0);
  await step('OSF resumes review', () => api(`/admin/applications/${id}/status`, { method: 'POST', cookie: A, body: { status: 'UNDER_REVIEW' } }), 'UNDER_REVIEW');
  await step('OSF scores', () => api(`/admin/evaluations/${id}`, { method: 'PUT', cookie: A, body: { solutionQuality: 9, relevance: 8, studentContribution: 9, outcome: 'RECOMMEND_SHORTLIST', internalNotes: 'Strong.' } }), 'UNDER_REVIEW', 0);
  await step('OSF shortlists', () => api(`/admin/challenges/${f.challenge}/shortlist`, { method: 'POST', cookie: A, body: { shortlisted: [id] } }), 'SHORTLISTED');
  await step('forwarded to the company', () => api(`/admin/applications/${id}/status`, { method: 'POST', cookie: A, body: { status: 'PENDING_COMPANY_EVALUATION' } }), 'PENDING_COMPANY_EVALUATION');
  assert.equal((await mine()).companyEvaluation.companyName, null, 'company name hidden before disclosure');
  await step('company name disclosed', () => api(`/admin/applications/${id}/company-stage`, { method: 'POST', cookie: A, body: { companyDisclosed: true } }), 'PENDING_COMPANY_EVALUATION');
  await step('company reviewing', () => api(`/admin/applications/${id}/status`, { method: 'POST', cookie: A, body: { status: 'UNDER_COMPANY_REVIEW' } }), 'UNDER_COMPANY_REVIEW');
  await step('discussion needed', () => api(`/admin/applications/${id}/status`, { method: 'POST', cookie: A, body: { status: 'FURTHER_DISCUSSION_REQUIRED' } }), 'FURTHER_DISCUSSION_REQUIRED');
  await step('discussion details', () => api(`/admin/applications/${id}/company-stage`, { method: 'POST', cookie: A, body: { discussionDetails: 'Call on Friday at 11:00.', opportunityDetails: 'Six-month paid internship.' } }), 'FURTHER_DISCUSSION_REQUIRED');
  await step('selected', () => api(`/admin/applications/${id}/status`, { method: 'POST', cookie: A, body: { status: 'SELECTED' } }), 'SELECTED');
  const final = await mine();
  assert.deepEqual([final.companyEvaluation.companyName, final.companyEvaluation.opportunity], ['Workflow Company', 'Six-month paid internship.']);
  // Retained history: both submission versions and the answered round.
  assert.equal((await api(`/student/applications/${id}/submission/versions`, { cookie: S })).body.versions.length, 2);
  assert.equal((await api(`/student/applications/${id}/questions`, { cookie: S })).body.rounds[0].answers[round.questions[0].id], 'Server-side checks on every field.');
  // The status history on the record matches the journey.
  const history = (await db.collection('applications').findOne({ _id: id })).status_history.map(h => h.to);
  assert.deepEqual(history, ['IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'CROSS_QUESTIONING', 'UNDER_REVIEW', 'SHORTLISTED', 'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED']);
  // Notification list, unread count and pagination after the journey.
  const total = await count();
  assert.equal(total, 13);
  const list = await api('/student/notifications', { cookie: S });
  assert.equal(list.body.notifications.length, 13); assert.equal(list.body.nextCursor, null);
  const times = list.body.notifications.map(n => n.createdAt);
  assert.deepEqual(times, [...times].sort().reverse(), 'newest first');
  for (const n of list.body.notifications) assert.equal(n.destination, `/student/applications/${id}`);
  assert.equal((await api('/student/notifications/unread-count', { cookie: S })).body.count, 13);
  assert.equal((await api(`/student/notifications/${list.body.notifications[0].id}/read`, { method: 'POST', cookie: S })).status, 200);
  assert.equal((await api('/student/notifications/unread-count', { cookie: S })).body.count, 12);
  for (let i = 0; i < 10; i++) await db.collection('notifications').insertOne({ _id: `extra-${f.student}-${i}`, role: 'student', account_id: f.student, event: 'TEST_FILL', resource_id: String(i), message: 'Older notice', destination: '/student/dashboard', read_at: null, created_at: new Date(Date.now() - 86400000 * (i + 2)).toISOString() });
  const page1 = await api('/student/notifications', { cookie: S });
  assert.equal(page1.body.notifications.length, 20); assert.ok(page1.body.nextCursor);
  const page2 = await api(`/student/notifications?cursor=${page1.body.nextCursor}`, { cookie: S });
  assert.equal(page2.body.notifications.length, 3); assert.equal(page2.body.nextCursor, null);
  assert.equal(new Set([...page1.body.notifications, ...page2.body.notifications].map(n => n.id)).size, 23);
  assert.equal((await api('/student/notifications/read-all', { method: 'POST', cookie: S })).status, 200);
  assert.equal((await api('/student/notifications/unread-count', { cookie: S })).body.count, 0);
});

test('students cannot reach admin evaluation records nor change their own status or score', { skip }, async () => {
  const f = await workflowFixture(db), S = f.studentCookie;
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: S })).status, 200);
  const sub = await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: S, body: { ...frdWork, status: 'SELECTED', candidate_outcome: 'SELECTED', total: 30, solutionQuality: 10 } });
  assert.equal(sub.status, 200);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'SUBMITTED', 'extra fields are ignored');
  for (const [path, method, body] of [
    ['/admin/evaluations', 'GET'], [`/admin/evaluations/${f.application}`, 'GET'], [`/admin/evaluations/${f.application}`, 'PUT', { solutionQuality: 10, relevance: 10, studentContribution: 10, outcome: 'RECOMMEND_SHORTLIST' }],
    [`/admin/evaluations/${f.application}/file`, 'GET'], [`/admin/evaluations/${f.application}/questions`, 'POST', { questions: ['Is this allowed?'], responseDeadline: new Date(Date.now() + 86400000).toISOString() }],
    [`/admin/challenges/${f.challenge}/shortlist`, 'GET'], [`/admin/challenges/${f.challenge}/shortlist`, 'POST', { shortlisted: [f.application] }],
    [`/admin/applications/${f.application}/company-stage`, 'POST', { companyDisclosed: true }], [`/admin/applications/${f.application}/status`, 'POST', { status: 'UNDER_REVIEW' }],
    [`/admin/applications/${f.application}`, 'GET'],
  ]) {
    const res = await api(path, { method, cookie: S, body });
    assert.ok([401, 403].includes(res.status), `${method} ${path} -> ${res.status}`);
  }
  for (const [path, method] of [[`/student/applications/${f.application}/status`, 'POST'], [`/student/applications/${f.application}/evaluation`, 'PUT'], [`/student/applications/${f.application}`, 'PATCH']]) {
    assert.equal((await api(path, { method, cookie: S, body: { status: 'SELECTED', total: 30 } })).status, 404, `${method} ${path}`);
  }
  const a = await db.collection('applications').findOne({ _id: f.application });
  assert.equal(a.status, 'SUBMITTED'); assert.equal(a.candidate_outcome, undefined);
  assert.equal(await db.collection('osf_evaluations').countDocuments({ application_id: f.application }), 0);
  const view = (await api('/student/applications', { cookie: S })).body.applications.find(x => x.id === f.application);
  for (const key of ['status_history', 'osf', 'internalNotes', 'candidate_notes', 'company_disclosed']) assert.ok(!(key in view), key);
});

test('every route-reachable application status write goes through the guarded helper', () => {
  // Any write that sets an application status outside the helper would skip the notification and audit
  // FRD section 11 requires. The two legacy repository writers below are not reachable from any route.
  const root = fileURLToPath(new URL('..', import.meta.url));
  const files = [];
  const walk = dir => { for (const e of readdirSync(dir, { withFileTypes: true })) { if (['test', 'testSupport', 'scripts', 'node_modules', 'uploads', 'data'].includes(e.name)) continue; const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
  walk(root);
  const allowed = [/applicationStatus\.js$/, /companyStage\.js$/];
  const legacy = ["async markInProgress(id, ts)", "status: 'PENDING', created_at: appliedAt"];
  const offenders = [];
  for (const file of files) {
    if (allowed.some(r => r.test(file))) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (!/applications'\)|\bapps\./.test(line) || !/(updateOne|updateMany|findOneAndUpdate|insertOne)\(/.test(line)) return;
      if (!/\$set:\s*\{[^}]*\bstatus\s*:/.test(line) && !/insertOne\([^)]*\bstatus\s*:/.test(line)) return;
      if (legacy.some(l => line.includes(l))) return;
      offenders.push(`${file}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], 'application status written outside changeApplicationStatus');
  // The one creation path (student accept) notifies explicitly; verify it is still there.
  const workflow = readFileSync(join(root, 'repositories', 'mongo', 'workflow.js'), 'utf8');
  assert.match(workflow, /status:'ACCEPTED'[\s\S]{0,600}g\.notify\('student'/);
});
