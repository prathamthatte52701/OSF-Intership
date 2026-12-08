import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { newId } from '../security.js';
import { Collection } from 'mongodb';
import { frdWork } from '../testSupport/frdWork.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'admin-controls-test-only-secret-at-least-32';
const mongo = await useThrowawayDb(), db = mongo?.db;
const { app, closeDatabase } = mongo ? await import('../index.js') : {};
const server = app && createServer(app);
if (server) { app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
async function api(path, { method = 'GET', cookie, body } = {}) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `192.0.2.${++ip % 240 + 1}`, ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await res.text();
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null, text, headers: res.headers };
}
const close = (f, reason = 'Required administrative closure.') => api(`/admin/challenges/${f.challenge}/close`, { method: 'POST', cookie: f.adminCookie, body: { reason } });
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await closeDatabase?.(); await mongo?.drop(); });

test('admin closes a published challenge atomically with reason, audit, all notifications and retained task time', { skip }, async () => {
  const f = await workflowFixture(db), other = await workflowFixture(db), deadline = new Date(Date.now() + 3600000).toISOString();
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'IN_PROGRESS', started_at: new Date().toISOString(), individual_deadline: deadline } });
  await db.collection('applications').insertOne({ _id: newId(), challenge_id: f.challenge, student_id: other.student, status: 'REJECTED' });
  const reason = 'Please correct the published requirements.';
  assert.equal((await close(f, `  ${reason}  `)).status, 200);
  const c = await db.collection('challenges').findOne({ _id: f.challenge });
  assert.equal(c.status, 'CLOSED'); assert.equal(c.status_revision, 1);
  assert.equal(c.closed_by, 'ADMIN'); assert.equal(c.closed_reason, reason); assert.equal(c.closed_by_admin_id, f.admin); assert.ok(c.closed_at);
  assert.ok(await db.collection('audit_logs').findOne({ action: 'challenge.admin_close', resource_id: f.challenge, reason, actor_id: f.admin }));
  const notifications = await db.collection('notifications').find({ event: 'CHALLENGE_ADMIN_CLOSED', resource_id: f.challenge }).toArray();
  assert.equal(notifications.length, 3);
  for (const row of notifications) { assert.match(row.message, /OSF administration/); assert.ok(row.message.includes(reason)); }
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).individual_deadline, deadline);
  const company = await api(`/company/challenges/${f.challenge}`, { cookie: f.companyCookie });
  assert.equal(company.body.challenge.closedBy, 'ADMIN'); assert.equal(company.body.challenge.closedReason, reason);
  const rows = await api('/admin/challenges', { cookie: f.adminCookie });
  assert.equal(rows.body.challenges.find(c => c._id === f.challenge).closedReason, reason);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: { ...frdWork, githubUrl: 'https://example.test/work' } })).status, 200);
});
test('admin close rejects missing, short, oversized and wrong-type reason', { skip }, async () => {
  const f = await workflowFixture(db);
  assert.equal((await api(`/admin/challenges/${f.challenge}/close`, { method: 'POST', cookie: f.adminCookie, body: {} })).status, 400);
  for (const reason of [undefined, '', 'x', '  ', 'x'.repeat(2001), [], {}]) {
    const result = await close(f, reason === undefined ? null : reason);
    assert.equal(result.status, 400); assert.equal(result.body.code, 'VALIDATION_FAILED');
    assert.ok(result.body.fields.reason);
  }
});
test('admin close permits PAUSED, refuses other statuses and names the current status', { skip }, async () => {
  const f = await workflowFixture(db);
  for (const status of ['DRAFT', 'CLOSED', 'ARCHIVED', 'SUSPENDED']) {
    await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { status } });
    const result = await close(f); assert.equal(result.status, 409); assert.ok(result.body.error.includes(status));
  }
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { status: 'PAUSED' } });
  assert.equal((await close(f)).status, 200);
});
test('all admin control routes reject company, student and missing sessions', { skip }, async () => {
  const f = await workflowFixture(db);
  for (const cookie of [undefined, f.companyCookie, f.studentCookie]) for (const [path, method] of [[`/admin/challenges/${f.challenge}/close`, 'POST'], ['/admin/applications', 'GET'], [`/admin/applications/${f.application}`, 'GET'], ['/admin/export/applications.csv', 'GET'], ['/admin/export/challenges.csv', 'GET']]) {
    assert.equal((await api(path, { method, cookie, ...(method === 'POST' ? { body: { reason: 'Administrative review.' } } : {}) })).status, 401, path);
  }
});
test('concurrent and repeated closes do not duplicate notifications; company may archive but cannot reopen', { skip }, async () => {
  const f = await workflowFixture(db), results = await Promise.all([close(f), close(f)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]); assert.equal((await close(f)).status, 409);
  assert.equal(await db.collection('notifications').countDocuments({ event: 'CHALLENGE_ADMIN_CLOSED', resource_id: f.challenge }), 2);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'challenge.admin_close', resource_id: f.challenge }), 1);
  assert.equal((await api(`/company/challenges/${f.challenge}/resume`, { method: 'POST', cookie: f.companyCookie, body: {} })).status, 409);
  assert.equal((await api(`/company/challenges/${f.challenge}/archive`, { method: 'POST', cookie: f.companyCookie, body: {} })).status, 200);
});
test('admin application reads whitelist names and published evaluation only, stay read-only, and include submission metadata', { skip }, async () => {
  const f = await workflowFixture(db), sentinel = 'PRIVATE_SENTINEL';
  await db.collection('students').updateOne({ _id: f.student }, { $set: { email: sentinel, phone: sentinel, college: sentinel, resume_reference: sentinel, future_private_field: sentinel } });
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { candidate_notes: sentinel, candidate_outcome: 'SELECTED' } });
  await db.collection('evaluations').insertOne({ _id: newId(), application_id: f.application, publication_status: 'DRAFT', feedback: sentinel, internal_notes: sentinel });
  const path = `/admin/applications?companyId=${f.company}`;
  assert.equal((await api(path, { cookie: f.adminCookie })).body.applications[0].evaluation, null);
  await db.collection('evaluations').updateOne({ application_id: f.application }, { $set: { publication_status: 'PUBLISHED', scores: [{ criterionId: '1', marks: 8, secret: sentinel }], weighted_total: 80, feedback: 'Published feedback.', evaluated_at: new Date().toISOString() } });
  await db.collection('submissions').insertOne({ _id: newId(), application_id: f.application, submitted_at: new Date().toISOString(), supporting_information: sentinel, github_url: sentinel });
  const before = await db.collection('applications').findOne({ _id: f.application }), audits = await db.collection('audit_logs').countDocuments({});
  for (const url of [path, `/admin/applications/${f.application}`]) {
    const result = await api(url, { cookie: f.adminCookie }); assert.equal(result.status, 200);
    assert.equal(result.text.includes(sentinel), false);
    const a = result.body.application || result.body.applications[0];
    assert.deepEqual(a.student, { id: f.student, fullName: 'Workflow Student' });
    assert.equal(a.evaluation.weightedTotal, 80); assert.deepEqual(a.evaluation.scores, [{ criterionId: '1', marks: 8 }]);
    if (result.body.application) assert.ok(a.submission.submittedAt);
  }
  assert.equal(await db.collection('audit_logs').countDocuments({}), audits);
  assert.deepEqual(await db.collection('applications').findOne({ _id: f.application }), before);
  assert.equal((await api('/admin/applications/missing', { cookie: f.adminCookie })).status, 404);
});
test('filtered admin CSV neutralises formula cells and audits filters; pagination and filters are shared with lists', { skip }, async () => {
  const f = await workflowFixture(db);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { role_title: '=SUM(1,2)' } });
  await db.collection('companies').updateOne({ _id: f.company }, { $set: { company_name: '+CMD' } });
  await db.collection('students').updateOne({ _id: f.student }, { $set: { full_name: '@formula' } });
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { candidate_outcome: 'SELECTED' } });
  const day = new Date().toISOString().slice(0, 10);
  const filter = `companyId=${f.company}&challengeId=${f.challenge}&status=ACCEPTED&outcome=SELECTED&from=${day}&to=${day}&search=%40formula`;
  const list = await api(`/admin/applications?${filter}&page=1&limit=1`, { cookie: f.adminCookie });
  assert.equal(list.status, 200); assert.equal(list.body.total, 1); assert.equal(list.body.applications.length, 1);
  assert.equal((await api(`/admin/applications?${filter}&page=2&limit=1`, { cookie: f.adminCookie })).body.applications.length, 0);
  const csv = await api(`/admin/export/applications.csv?${filter}`, { cookie: f.adminCookie });
  assert.equal(csv.status, 200); assert.ok(csv.text.includes('"\'=SUM')); assert.ok(csv.text.includes('"\'+CMD')); assert.ok(csv.text.includes('"\'@formula'));
  const challenges = await api(`/admin/export/challenges.csv?companyId=${f.company}`, { cookie: f.adminCookie });
  assert.ok(challenges.text.includes('"\'=SUM'));
  const audit = await db.collection('audit_logs').findOne({ action: 'export.admin', kind: 'applications' });
  assert.equal(audit.filters.companyId, f.company); assert.equal(audit.filters.search, '@formula');
  for (const query of ['limit=10000', 'page=-1', 'from=bad', 'from=2026-12-31&to=2026-01-01', 'companyId=a&companyId=b']) assert.equal((await api(`/admin/applications?${query}`, { cookie: f.adminCookie })).status, 400);
});
test('admin exports cap rows and mark truncation even when a concurrent insert makes the count stale', { skip }, async t => {
  const f = await workflowFixture(db), stamp = new Date().toISOString();
  await db.collection('challenges').insertMany(Array.from({ length: 5000 }, (_, i) => ({ _id: `${f.company}-${i}`, company_id: f.company, role_title: 'Cap check', status: 'DRAFT', created_at: stamp })));
  const originalCount = Collection.prototype.countDocuments;
  t.mock.method(Collection.prototype, 'countDocuments', function (filter, ...rest) {
    if (this.collectionName === 'challenges' && filter.company_id === f.company) return Promise.resolve(5000);
    return originalCount.call(this, filter, ...rest);
  });
  const result = await api(`/admin/export/challenges.csv?companyId=${f.company}`, { cookie: f.adminCookie });
  assert.equal(result.status, 200); assert.equal(result.headers.get('x-export-truncated'), 'true'); assert.equal(result.headers.get('x-export-row-limit'), '5000');
  assert.equal(result.text.split('\r\n').length, 5001);
});

test('admin challenge pagination reaches all 151 rows and applies global search/status before paging', { skip }, async () => {
  const f = await workflowFixture(db), stamp = new Date().toISOString();
  await db.collection('challenges').deleteOne({ _id: f.challenge });
  await db.collection('challenges').insertMany(Array.from({ length: 151 }, (_, i) => ({
    _id: `${f.company}-${String(i).padStart(3, '0')}`, company_id: f.company,
    role_title: `Boundary ${i}`, status: i % 2 ? 'PAUSED' : 'PUBLISHED', created_at: stamp,
    overall_deadline: new Date(Date.now() + 86400000).toISOString(),
  })));
  const seen = [];
  for (let page = 1; page <= 6; page++) {
    const result = await api(`/admin/challenges?companyId=${f.company}&page=${page}&limit=30`, { cookie: f.adminCookie });
    assert.equal(result.status, 200); assert.equal(result.body.total, 151);
    assert.equal(result.body.challenges.length, page === 6 ? 1 : 30);
    seen.push(...result.body.challenges.map(c => c._id));
  }
  assert.equal(new Set(seen).size, 151);
  const result = await api(`/admin/challenges?companyId=${f.company}&search=Boundary%20150&status=ACTIVE&limit=30`, { cookie: f.adminCookie });
  assert.equal(result.body.total, 1); assert.equal(result.body.challenges[0].role_title, 'Boundary 150');
  assert.equal((await api(`/admin/challenges?companyId=${f.company}&search=Boundary%20150&status=PAUSED`, { cookie: f.adminCookie })).body.total, 0);
  for (const query of ['page=0', 'page=-1', 'page=1.5', 'limit=0', 'limit=101', 'limit=no']) {
    assert.equal((await api(`/admin/challenges?${query}`, { cookie: f.adminCookie })).status, 400);
  }
});

test('application CSV caps more than5000 matches, audits the active filters and excludes private fields', { skip }, async () => {
  const f = await workflowFixture(db), stamp = new Date().toISOString(), secret = 'CSV_PRIVATE_SENTINEL';
  const students = Array.from({ length: 5001 }, (_, i) => ({ _id: newId(), account_id: newId(), full_name: `@Export person ${i}`, email: secret, phone: secret, resume_reference: secret }));
  await db.collection('students').insertMany(students);
  await db.collection('applications').insertMany(students.map(s => ({ _id: newId(), student_id: s._id, challenge_id: f.challenge, status: 'PENDING', applied_at: stamp, candidate_notes: secret })));
  const query = `companyId=${f.company}&status=PENDING&search=Export%20person`;
  const result = await api(`/admin/export/applications.csv?${query}`, { cookie: f.adminCookie });
  assert.equal(result.status, 200); assert.equal(result.headers.get('x-export-truncated'), 'true');
  assert.equal(result.headers.get('x-export-row-limit'), '5000');
  assert.equal(result.text.split('\r\n').length, 5001);
  assert.equal(result.text.includes(secret), false); assert.ok(result.text.includes('"\'@Export person'));
  const audit = await db.collection('audit_logs').findOne({ action: 'export.admin', kind: 'applications', 'filters.companyId': f.company });
  assert.equal(audit.truncated, true); assert.equal(audit.row_count, 5000); assert.equal(audit.filters.status, 'PENDING');
  assert.equal(audit.filters.search, 'Export person');
});
