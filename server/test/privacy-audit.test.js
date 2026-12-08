import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
import { newId } from '../security.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'privacy-audit-test-only-secret-32chars-x';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
async function api(path, { method = 'GET', cookie, body } = {}) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await res.text();
  let parsed = null; try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
  return { status: res.status, body: parsed, text };
}
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });

// Every object in a response that describes a student (has fullName) and the keys it carries.
function studentShapes(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach(v => studentShapes(v, out));
  else if (value && typeof value === 'object') {
    if ('fullName' in value) out.add(Object.keys(value).sort().join(','));
    Object.values(value).forEach(v => studentShapes(v, out));
  }
  return out;
}

test('final gate privacy audit on real responses: company sees only name, skills and projects; internal notes stay put; company name hidden until disclosed', { skip }, async () => {
  const f = await workflowFixture(db), S = f.studentCookie, C = f.companyCookie, A = f.adminCookie;
  const PRIVATE = { college: 'PRIV-COLLEGE', degree: 'PRIV-DEGREE', graduation_year: 2031, location: 'PRIV-LOCATION', linkedin_url: 'https://linkedin.example/priv-profile', github_url: 'https://github.example/priv-profile', about: 'PRIV-ABOUT', resume_reference: 'PRIV-RESUME', portfolio_url: 'https://portfolio.example/priv' };
  await db.collection('students').updateOne({ _id: f.student }, { $set: { full_name: 'Audit Student', ...PRIVATE } });
  await db.collection('student_users').updateOne({ _id: f.account }, { $set: { email: 'priv-audit-student@example.test', phone: 'PRIV-PHONE-9999' } });
  await db.collection('student_skills').insertOne({ _id: newId(), student_id: f.student, skill: 'Node' });
  await db.collection('student_projects').insertOne({ _id: newId(), student_id: f.student, title: 'Public project', description: 'Shown to companies.', project_url: 'https://example.org/public-project' });
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: S })).status, 200);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: S, body: frdWork })).status, 200);
  for (const status of ['UNDER_REVIEW', 'SHORTLISTED', 'PENDING_COMPANY_EVALUATION', 'SELECTED']) assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: A, body: { status } })).status, 200, status);
  assert.equal((await api(`/admin/evaluations/${f.application}`, { method: 'PUT', cookie: A, body: { solutionQuality: 5, relevance: 5, studentContribution: 5, outcome: 'RECOMMEND_SHORTLIST', internalNotes: 'OSF-INTERNAL-AUDIT' } })).status, 409, 'scoring closed after the shortlist decision');
  await db.collection('osf_evaluations').insertOne({ _id: f.application, application_id: f.application, challenge_id: f.challenge, solution_quality: 5, relevance: 5, student_contribution: 5, total: 15, internal_notes: 'OSF-INTERNAL-AUDIT', outcome: 'RECOMMEND_SHORTLIST' });
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { candidate_notes: 'COMPANY-NOTE-AUDIT' } });
  await db.collection('evaluations').insertOne({ _id: newId(), application_id: f.application, challenge_id: f.challenge, company_id: f.company, internal_notes: 'COMPANY-EVAL-NOTE-AUDIT', scores: [], publication_status: 'DRAFT' });
  assert.equal((await api(`/company/saved-students/${f.student}`, { method: 'POST', cookie: C, body: { note: 'COMPANY-SAVED-NOTE-AUDIT' } })).status, 201);

  const report = { generatedAt: new Date().toISOString(), company: {}, student: {}, admin: {} };
  const companyLeak = /PRIV-|priv-audit-student@example\.test|OSF-INTERNAL-AUDIT|solutionQuality|studentContribution|osf_evaluation/;
  for (const path of [`/company/challenges/${f.challenge}/applications`, `/company/applications/${f.application}`, `/company/applications/${f.application}/student`, `/company/applications/${f.application}/submission`, `/company/applications/${f.application}/evaluation`, '/company/talent', `/company/talent/${f.student}`, '/company/saved-students', '/company/dashboard', `/company/challenges/${f.challenge}/rankings`, `/company/challenges/${f.challenge}/results.csv`, '/company/notifications']) {
    const res = await api(path, { cookie: C });
    assert.equal(res.status, 200, path);
    assert.doesNotMatch(res.text, companyLeak, path);
    const shapes = [...studentShapes(res.body)];
    for (const shape of shapes) for (const key of ['email', 'phone', 'college', 'degree', 'graduationYear', 'location', 'linkedinUrl', 'githubUrl', 'portfolioUrl', 'about', 'resumeReference']) assert.ok(!shape.split(',').includes(key), `${path} returns ${key}`);
    report.company[path] = { status: res.status, studentObjectKeys: shapes };
  }
  const studentLeak = /COMPANY-NOTE-AUDIT|COMPANY-EVAL-NOTE-AUDIT|COMPANY-SAVED-NOTE-AUDIT|OSF-INTERNAL-AUDIT|solutionQuality|internal_notes|candidate_notes/;
  for (const path of ['/student/applications', `/student/applications/${f.application}/submission`, `/student/applications/${f.application}/submission/versions`, `/student/applications/${f.application}/questions`, '/student/notifications', '/student/dashboard']) {
    const res = await api(path, { cookie: S });
    assert.equal(res.status, 200, path);
    assert.doesNotMatch(res.text, studentLeak, path);
    report.student[path] = { status: res.status, topLevelKeys: Object.keys(res.body || {}) };
  }
  const mine = async () => (await api('/student/applications', { cookie: S })).body.applications.find(a => a.id === f.application).companyEvaluation;
  assert.equal((await mine()).companyName, null);
  report.student.companyNameBeforeDisclosure = (await mine()).companyName;
  assert.equal((await api(`/admin/applications/${f.application}/company-stage`, { method: 'POST', cookie: A, body: { companyDisclosed: true } })).status, 200);
  assert.equal((await mine()).companyName, 'Workflow Company');
  report.student.companyNameAfterDisclosure = (await mine()).companyName;
  const adminLeak = /COMPANY-NOTE-AUDIT|COMPANY-EVAL-NOTE-AUDIT|COMPANY-SAVED-NOTE-AUDIT|internal_notes|candidate_notes/;
  for (const path of [`/admin/applications/${f.application}`, '/admin/applications', `/admin/evaluations/${f.application}`, '/admin/evaluations', `/admin/challenges/${f.challenge}/shortlist`]) {
    const res = await api(path, { cookie: A });
    assert.equal(res.status, 200, path);
    assert.doesNotMatch(res.text, adminLeak, path);
    report.admin[path] = { status: res.status, studentObjectKeys: [...studentShapes(res.body)] };
  }
  const dir = fileURLToPath(new URL('../../artifacts/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}privacy-audit.json`, JSON.stringify(report, null, 2));
});
