import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { newId } from '../security.js';
import { challengeInput } from '../workflowRules.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'submit-work-test-only-secret-32chars-xx';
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

const work = (extra = {}) => ({ projectTitle: 'Order tracker', solutionDescription: 'A small service that tracks orders end to end.', approach: 'Layered service with validation and tests.', finalResults: 'All flows work; p95 under 200 ms.', githubUrl: 'https://github.com/example/order-tracker', ...extra });
async function started({ team = false } = {}) {
  const f = await workflowFixture(db);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { allows_team: team } });
  const res = await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie });
  assert.equal(res.status, 200);
  return f;
}
const submit = (f, body = work(), cookie = f.studentCookie, id = f.application) => api(`/student/applications/${id}/submission`, { method: 'PUT', cookie, body });
const versions = f => db.collection('submission_versions').find({ application_id: f.application }).sort({ version: 1 }).toArray();
const statusNotes = f => db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS', resource_id: { $regex: `^${f.application}:` } });

test('happy path: nine fields saved, Submission ID issued, status SUBMITTED, one notification, one audit, OSF told', { skip }, async () => {
  const f = await started();
  const before = await statusNotes(f);
  const res = await submit(f, work({ deployedUrl: 'https://tracker.example.org', videoUrl: 'https://video.example.org/demo', supportingInformation: 'Setup notes in README.' }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const s = res.body.submission;
  assert.match(s.submissionCode, /^OSF-[A-Z0-9]{8}$/);
  for (const [k, v] of Object.entries({ projectTitle: 'Order tracker', approach: 'Layered service with validation and tests.', finalResults: 'All flows work; p95 under 200 ms.', videoUrl: 'https://video.example.org/demo', deployedUrl: 'https://tracker.example.org/', individualContribution: null })) assert.equal(s[k], v, k);
  assert.ok(s.submittedAt);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'SUBMITTED');
  assert.equal(await statusNotes(f), before + 1);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'application.status', resource_id: f.application, to: 'SUBMITTED' }), 1);
  assert.equal(await db.collection('notifications').countDocuments({ role: 'admin', account_id: f.admin, event: 'SUBMISSION_RECEIVED', resource_id: f.application }), 1);
  assert.equal((await versions(f)).length, 1);
  const read = await api(`/student/applications/${f.application}/submission`, { cookie: f.studentCookie });
  assert.equal(read.body.submission.submissionCode, s.submissionCode);
  for (const key of ['student_id', 'internal_notes', 'storage_key', '_id']) assert.ok(!(key in read.body.submission), key);
});

test('validation: every required field blocks with its own field error; URLs and lengths are checked server-side', { skip }, async () => {
  const f = await started();
  const empty = await submit(f, {});
  assert.equal(empty.status, 400);
  for (const k of ['projectTitle', 'solutionDescription', 'approach', 'finalResults']) assert.ok(empty.body.fields?.[k], k);
  assert.equal((await submit(f, work({ projectTitle: '   ' }))).body.fields?.projectTitle !== undefined, true);
  for (const k of ['githubUrl', 'deployedUrl', 'videoUrl']) {
    const bad = await submit(f, work({ [k]: 'javascript:alert(1)' }));
    assert.equal(bad.status, 400, k); assert.ok(bad.body.fields?.[k], k);
  }
  assert.equal((await submit(f, work({ projectTitle: 'x'.repeat(201) }))).status, 400);
  assert.equal((await submit(f, work({ finalResults: 'x'.repeat(10001) }))).status, 400);
  assert.equal((await submit(f, work({ projectTitle: 42 }))).status, 400, 'wrong type');
  assert.equal((await submit(f, work({ fileReference: 'missing-file' }))).status, 400);
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'IN_PROGRESS');
  assert.equal((await versions(f)).length, 0);
  const minimal = await submit(f, work({ githubUrl: '' }));
  assert.equal(minimal.status, 200, 'GitHub, demo and video are optional');
});

test('Individual Contribution is required only when the challenge allows team participation', { skip }, async () => {
  const solo = await started();
  const ignored = await submit(solo, work({ individualContribution: 'Did everything.' }));
  assert.equal(ignored.status, 200); assert.equal(ignored.body.submission.individualContribution, null);
  const team = await started({ team: true });
  const missing = await submit(team);
  assert.equal(missing.status, 400); assert.ok(missing.body.fields?.individualContribution);
  const ok = await submit(team, work({ individualContribution: 'I built the API and the tests.' }));
  assert.equal(ok.status, 200); assert.equal(ok.body.submission.individualContribution, 'I built the API and the tests.');
  const c = await db.collection('challenges').findOne({ _id: team.challenge });
  await db.collection('challenges').updateOne({ _id: team.challenge }, { $set: challengeInput({ expectedDeliverables: 'Repository.' }, c) });
  const edit = await api(`/company/challenges/${team.challenge}`, { method: 'PUT', cookie: team.companyCookie, body: { allowsTeam: true } });
  assert.equal(edit.status, 200); assert.equal(edit.body.challenge.allowsTeam, true);
  assert.equal((await api(`/company/challenges/${team.challenge}`, { method: 'PUT', cookie: team.companyCookie, body: { allowsTeam: 'yes' } })).status, 400);
});

test('deadline is enforced by the server: one second late is refused whatever the client sends', { skip }, async () => {
  const f = await started();
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { individual_deadline: new Date(Date.now() - 1000).toISOString() } });
  const late = await submit(f, work({ submittedAt: new Date(Date.now() - 86400000).toISOString() }));
  assert.equal(late.status, 409);
  assert.equal((await versions(f)).length, 0);
  assert.equal(await db.collection('submissions').countDocuments({ application_id: f.application, submitted_at: { $ne: null } }), 0);
  const g = await started();
  const extended = new Date(Date.now() + 3 * 86400000).toISOString();
  await db.collection('applications').updateOne({ _id: g.application }, { $set: { individual_deadline: new Date(Date.now() - 1000).toISOString(), deadline_extended_to: extended } });
  const list = (await api('/student/applications', { cookie: g.studentCookie })).body.applications.find(a => a.id === g.application);
  assert.ok(list.individualDeadline, 'countdown source is the server deadline');
});

test('resubmitting keeps one Submission ID and retains every earlier version', { skip }, async () => {
  const f = await started();
  const first = await submit(f);
  const second = await submit(f, work({ finalResults: 'Improved: p95 under 120 ms.' }));
  assert.equal(second.status, 200);
  assert.equal(second.body.submission.submissionCode, first.body.submission.submissionCode, 'stable ID');
  const v = await versions(f);
  assert.deepEqual(v.map(x => x.version), [1, 2]);
  assert.equal(v[0].final_results, 'All flows work; p95 under 200 ms.');
  const listed = await api(`/student/applications/${f.application}/submission/versions`, { cookie: f.studentCookie });
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.versions.map(x => [x.version, x.finalResults]), [[1, 'All flows work; p95 under 200 ms.'], [2, 'Improved: p95 under 120 ms.']]);
  assert.equal(await db.collection('submissions').countDocuments({ application_id: f.application }), 1);
  const g = await started();
  assert.equal((await api(`/student/applications/${f.application}/submission/versions`, { cookie: g.studentCookie })).status, 404, 'another student cannot read the history');
});

test('double click and concurrent identical submits create one submission and one version', { skip }, async () => {
  const f = await started();
  const results = await Promise.all([submit(f), submit(f), submit(f)]);
  assert.ok(results.every(r => r.status === 200), JSON.stringify(results.map(r => r.status)));
  assert.equal(new Set(results.map(r => r.body.submission.submissionCode)).size, 1);
  assert.equal(await db.collection('submissions').countDocuments({ application_id: f.application }), 1);
  assert.equal((await versions(f)).length, 1);
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS', message: /submitted/ }), 1);
});

test('permissions: other student, company, admin, anonymous, not started and under OSF review are all refused', { skip }, async () => {
  const f = await started(), g = await started();
  assert.equal((await submit(f, work(), g.studentCookie)).status, 404);
  assert.equal((await submit(f, work(), f.companyCookie)).status, 401);
  assert.equal((await submit(f, work(), f.adminCookie)).status, 401);
  assert.equal((await submit(f, work(), null)).status, 401);
  const h = await workflowFixture(db);
  assert.equal((await submit(h)).status, 409, 'ACCEPTED but not started');
  assert.equal((await submit(f)).status, 200);
  assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'UNDER_REVIEW' } })).status, 200);
  assert.equal((await submit(f, work({ finalResults: 'Changed after review began.' }))).status, 409, 'locked once OSF review starts');
  assert.equal((await versions(f)).length, 1);
});

test('expiry only ever applies to work in progress: OSF statuses survive a passed deadline', { skip }, async () => {
  const f = await started();
  assert.equal((await submit(f)).status, 200);
  for (const status of ['UNDER_REVIEW', 'SHORTLISTED']) assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status } })).status, 200);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { individual_deadline: new Date(Date.now() - 1000).toISOString() } });
  await api('/student/applications', { cookie: f.studentCookie });
  await api(`/company/challenges/${f.challenge}/applications`, { cookie: f.companyCookie });
  assert.equal((await db.collection('applications').findOne({ _id: f.application })).status, 'SHORTLISTED');
  const g = await started();
  await db.collection('applications').updateOne({ _id: g.application }, { $set: { individual_deadline: new Date(Date.now() - 1000).toISOString() } });
  const before = await statusNotes(g);
  await api('/student/applications', { cookie: g.studentCookie });
  await api('/student/applications', { cookie: g.studentCookie });
  assert.equal((await db.collection('applications').findOne({ _id: g.application })).status, 'EXPIRED');
  assert.equal(await statusNotes(g), before + 1, 'expiry notifies exactly once');
});

test('Submission IDs are unique across submissions', { skip }, async () => {
  const codes = [];
  for (let i = 0; i < 4; i++) { const f = await started(); codes.push((await submit(f)).body.submission.submissionCode); }
  assert.equal(new Set(codes).size, codes.length);
  const indexes = await db.collection('submissions').indexes();
  assert.ok(indexes.some(i => i.unique && i.key.submission_code === 1));
  assert.ok(newId());
});
