import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
import { defaultOsfScore } from '../testSupport/osfScore.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'osf-evaluation-test-only-secret-32chars-x';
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

const OSF_NOTE = 'OSF INTERNAL NOTE 7731';
const score = ({ marks = [8, 7, 9], ...extra } = {}) => defaultOsfScore(marks, { internalNotes: OSF_NOTE, ...extra });
async function submitted(name = 'Evaluated Student') {
  const f = await workflowFixture(db);
  await db.collection('students').updateOne({ _id: f.student }, { $set: { full_name: name } });
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  const s = await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: { ...frdWork, githubUrl: 'https://github.com/example/work' } });
  assert.equal(s.status, 200);
  return f;
}
const save = (f, body = score(), cookie = f.adminCookie) => api(`/admin/evaluations/${f.application}`, { method: 'PUT', cookie, body });

test('a new submission appears in the OSF evaluation list automatically, with filters and server pagination', { skip }, async () => {
  const f = await submitted('Listed Student Alpha');
  const list = await api(`/admin/evaluations?challengeId=${f.challenge}`, { cookie: f.adminCookie });
  assert.equal(list.status, 200);
  assert.equal(list.body.total, 1);
  const row = list.body.evaluations[0];
  assert.equal(row.id, f.application); assert.equal(row.status, 'SUBMITTED'); assert.match(row.submissionCode, /^OSF-/);
  assert.equal(row.student.fullName, 'Listed Student Alpha'); assert.equal(row.evaluation, null);
  assert.equal((await api(`/admin/evaluations?challengeId=${f.challenge}&evaluated=true`, { cookie: f.adminCookie })).body.total, 0);
  assert.equal((await api(`/admin/evaluations?challengeId=${f.challenge}&search=nobody-matches`, { cookie: f.adminCookie })).body.total, 0);
  assert.equal((await api(`/admin/evaluations?search=Listed%20Student%20Alpha`, { cookie: f.adminCookie })).body.total, 1);
  assert.equal((await api(`/admin/evaluations?challengeId=${f.challenge}&status=UNDER_REVIEW`, { cookie: f.adminCookie })).body.total, 0);
  const g = await workflowFixture(db);
  assert.equal((await api(`/admin/evaluations?challengeId=${g.challenge}`, { cookie: g.adminCookie })).body.total, 0, 'unsubmitted work is not listed');
  const paged = await api('/admin/evaluations?page=1&limit=1', { cookie: f.adminCookie });
  assert.equal(paged.body.evaluations.length, 1); assert.equal(paged.body.limit, 1); assert.ok(paged.body.total >= 1);
  assert.equal((await api('/admin/evaluations?status=NOPE', { cookie: f.adminCookie })).status, 400);
});

test('admin scores the resolved rubric with rationales, notes and outcome; exactly one audit row per save', { skip }, async () => {
  const f = await submitted();
  const res = await save(f);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const e = res.body.evaluation;
  assert.deepEqual(e.scores, score().scores);
  assert.deepEqual([e.total, e.maximum, e.rubricRevision, e.outcome, e.internalNotes], [80, 100, 0, 'RECOMMEND_SHORTLIST', OSF_NOTE]);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'osf_evaluation.save', resource_id: f.application }), 1);
  const again = await save(f, score({ marks: [8, 10, 9], outcome: 'NEEDS_CLARIFICATION' }));
  assert.equal(again.body.evaluation.total, 90);
  assert.equal(await db.collection('osf_evaluations').countDocuments({ application_id: f.application }), 1);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'osf_evaluation.save', resource_id: f.application }), 2);
  const audit = await db.collection('audit_logs').findOne({ action: 'osf_evaluation.save', resource_id: f.application });
  assert.ok(!JSON.stringify(audit).includes(OSF_NOTE), 'notes are not copied into the audit trail');
  const detail = await api(`/admin/evaluations/${f.application}`, { cookie: f.adminCookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.evaluation.total, 90);
  assert.equal(detail.body.submission.projectTitle, 'Challenge work');
  assert.deepEqual(detail.body.allowedStatuses, ['UNDER_REVIEW']);
  const list = await api(`/admin/evaluations?challengeId=${f.challenge}&evaluated=true`, { cookie: f.adminCookie });
  assert.equal(list.body.total, 1); assert.equal(list.body.evaluations[0].evaluation.total, 90);
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, message: /evaluat/i, event: { $ne: 'APPLICATION_STATUS' } }), 0, 'saving a score is not a status change');
});

test('validation: rubric bounds, finite numeric marks, rationale, outcome and note limits', { skip }, async () => {
  const f = await submitted();
  for (const [bad, field] of [[{ marks: [11, 7, 9] }, 'scores'], [{ marks: [8, -1, 9] }, 'scores'], [{ marks: [8, 7, 10.5] }, 'scores'], [{ marks: ['8', 7, 9] }, 'scores'], [{ marks: [8, undefined, 9] }, 'scores'], [{ scores: score().scores.map((s, i) => i === 0 ? { ...s, rationale: '' } : s) }, 'scores.1.rationale'], [{ outcome: 'SELECTED' }, 'outcome'], [{ internalNotes: 'x'.repeat(5001) }, 'internalNotes']]) {
    const res = await save(f, score(bad));
    assert.equal(res.status, 400, JSON.stringify(bad)); assert.ok(res.body.fields?.[field], field);
  }
  assert.equal(await db.collection('osf_evaluations').countDocuments({ application_id: f.application }), 0);
  assert.equal((await save(f, score({ internalNotes: '' }))).status, 200, 'notes are optional');
  const fractional = await save(f, score({ marks: [8, 7, 7.5] }));
  assert.equal(fractional.status, 200); assert.equal(fractional.body.evaluation.total, 75, 'rubric scores support fractional marks');
});

test('evaluation is open only from SUBMITTED to CROSS_QUESTIONING', { skip }, async () => {
  const f = await workflowFixture(db);
  assert.equal((await save(f)).status, 404, 'ACCEPTED work has no submission to evaluate');
  const g = await submitted();
  for (const status of ['UNDER_REVIEW', 'CROSS_QUESTIONING']) { await db.collection('applications').updateOne({ _id: g.application }, { $set: { status } }); assert.equal((await save(g)).status, 200, status); }
  for (const status of ['SHORTLISTED', 'NOT_SHORTLISTED', 'SELECTED', 'WITHDRAWN']) { await db.collection('applications').updateOne({ _id: g.application }, { $set: { status } }); assert.equal((await save(g)).status, 409, status); }
  assert.equal((await api('/admin/evaluations/does-not-exist', { cookie: g.adminCookie })).status, 404);
  assert.equal((await save({ ...g, application: 'does-not-exist' })).status, 404);
});

test('non-admins are denied every evaluation endpoint with PERMISSION_DENIED; anonymous must sign in', { skip }, async () => {
  const f = await submitted();
  for (const cookie of [f.companyCookie, f.studentCookie]) {
    for (const res of [await api('/admin/evaluations', { cookie }), await api(`/admin/evaluations/${f.application}`, { cookie }), await save(f, score(), cookie)]) {
      assert.equal(res.status, 403); assert.equal(res.body.code, 'PERMISSION_DENIED');
    }
  }
  assert.equal((await api('/admin/evaluations')).status, 401);
  for (const cookie of [f.companyCookie, f.studentCookie]) assert.equal((await api(`/admin/evaluations/${f.application}/file`, { cookie })).status, 403);
  assert.equal((await api(`/admin/evaluations/${f.application}/file`, { cookie: f.adminCookie })).status, 404, 'no document uploaded');
  assert.equal(await db.collection('osf_evaluations').countDocuments({ application_id: f.application }), 0);
});

test('privacy: OSF scores and notes never reach a student or company response; company notes never reach OSF', { skip }, async () => {
  const f = await submitted();
  await db.collection('evaluations').insertOne({ _id: `ce-${f.application}`, application_id: f.application, challenge_id: f.challenge, company_id: f.company, internal_notes: 'COMPANY PRIVATE 5521', scores: [], publication_status: 'DRAFT' });
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { candidate_notes: 'COMPANY CANDIDATE 8810' } });
  assert.equal((await save(f)).status, 200);
  const leak = /OSF INTERNAL NOTE 7731|solutionQuality|studentContribution|RECOMMEND_SHORTLIST|osf_evaluation|criterion_scores|rubricRevision|Criterion 1 justification/;
  for (const path of ['/student/applications', `/student/applications/${f.application}/submission`, `/student/applications/${f.application}/submission/versions`, '/student/notifications', '/student/dashboard']) {
    const res = await api(path, { cookie: f.studentCookie });
    assert.equal(res.status, 200, path); assert.doesNotMatch(res.text, leak, path);
  }
  for (const path of [`/company/challenges/${f.challenge}/applications`, `/company/applications/${f.application}`, `/company/applications/${f.application}/submission`, `/company/applications/${f.application}/evaluation`, '/company/dashboard', `/company/challenges/${f.challenge}/results.csv`, '/company/notifications']) {
    const res = await api(path, { cookie: f.companyCookie });
    assert.equal(res.status, 200, path); assert.doesNotMatch(res.text, leak, path);
  }
  for (const path of [`/admin/evaluations/${f.application}`, `/admin/evaluations?challengeId=${f.challenge}`]) {
    const res = await api(path, { cookie: f.adminCookie });
    assert.doesNotMatch(res.text, /COMPANY PRIVATE 5521|COMPANY CANDIDATE 8810|internal_notes|candidate_notes/, path);
  }
});

test('concurrent saves keep one evaluation record', { skip }, async () => {
  const f = await submitted();
  const results = await Promise.all([save(f, score({ marks: [8, 1, 9] })), save(f, score({ marks: [8, 2, 9] })), save(f, score({ marks: [8, 3, 9] }))]);
  assert.ok(results.every(r => r.status === 200), JSON.stringify(results.map(r => r.status)));
  assert.equal(await db.collection('osf_evaluations').countDocuments({ application_id: f.application }), 1);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'osf_evaluation.save', resource_id: f.application }), 3);
});

test('evaluators can open the submitted supporting document', { skip }, async () => {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  const up = await fetch(`${base}/student/applications/${f.application}/file`, { method: 'PUT', headers: { cookie: f.studentCookie, 'content-type': 'text/plain', 'x-file-name': 'notes.txt', 'x-forwarded-for': '198.51.100.250' }, body: 'Setup notes for evaluators.' });
  assert.equal(up.status, 201, await up.clone().text());
  const fileId = (await up.json()).file.id;
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: { ...frdWork, fileReference: fileId } })).status, 200);
  const detail = await api(`/admin/evaluations/${f.application}`, { cookie: f.adminCookie });
  assert.equal(detail.body.submission.file.name, 'notes.txt');
  assert.ok(!('storage_key' in detail.body.submission.file) && !detail.text.includes('storage_key'));
  const file = await fetch(`${base}/admin/evaluations/${f.application}/file`, { headers: { cookie: f.adminCookie, 'x-forwarded-for': '198.51.100.251' } });
  assert.equal(file.status, 200); assert.equal(await file.text(), 'Setup notes for evaluators.');
});
