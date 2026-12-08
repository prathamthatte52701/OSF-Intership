import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { APPLICATION_STATUSES, ADMIN_SET_STATUSES, STATUS_TRANSITIONS } from '../applicationStatus.js';
import { statusMap, severity } from '../../client/src/student/ui/data.mjs';
import { STATES, LEVELS } from '../../client/src/admin/ui/severity.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'status-model-test-only-secret-32chars-x';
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
const setStatus = (f, status, cookie = f.adminCookie, id = f.application) => api(`/admin/applications/${id}/status`, { method: 'POST', cookie, body: { status } });
const submitted = async () => { const f = await workflowFixture(db); await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED' } }); return f; };
const notes = f => db.collection('notifications').countDocuments({ event: 'APPLICATION_STATUS', account_id: f.student, resource_id: { $regex: `^${f.application}:` } });
const audits = f => db.collection('audit_logs').countDocuments({ action: 'application.status', resource_id: f.application });

test('every status has a label and a valid severity level in the student and admin maps', () => {
  for (const s of APPLICATION_STATUSES) {
    assert.ok(statusMap[s], `student label for ${s}`);
    assert.ok(severity[statusMap[s][0]], `student level for ${s}`);
    assert.ok(STATES.application[s], `admin label for ${s}`);
    assert.ok(LEVELS[STATES.application[s][0]], `admin level for ${s}`);
  }
  for (const [from, list] of Object.entries(STATUS_TRANSITIONS)) { assert.ok(APPLICATION_STATUSES.includes(from)); for (const to of list) assert.ok(APPLICATION_STATUSES.includes(to)); }
  assert.deepEqual(Object.keys(STATUS_TRANSITIONS).sort(), [...APPLICATION_STATUSES].sort());
});

test('full OSF path: each change writes exactly one student notification and one audit row', { skip }, async () => {
  const f = await submitted();
  const path = ['UNDER_REVIEW', 'CROSS_QUESTIONING', 'UNDER_REVIEW', 'SHORTLISTED', 'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED'];
  for (const [i, status] of path.entries()) {
    const res = await setStatus(f, status);
    assert.equal(res.status, 200, status);
    assert.equal(res.body.application.status, status);
    assert.equal(await notes(f), i + 1, `notification for ${status}`);
    assert.equal(await audits(f), i + 1, `audit for ${status}`);
  }
  const a = await db.collection('applications').findOne({ _id: f.application });
  assert.equal(a.candidate_outcome, 'SELECTED', 'consent flow gate stays in step');
  const n = await db.collection('notifications').find({ event: 'APPLICATION_STATUS', account_id: f.student }).toArray();
  for (const row of n) assert.equal(row.destination, `/student/applications/${f.application}`);
  const view = await api('/student/applications', { cookie: f.studentCookie });
  assert.equal(view.status, 200);
  assert.equal(view.body.applications.find(x => x.id === f.application).status, 'SELECTED', 'dashboard reflects the change');
});

test('transition matrix: allowed moves succeed, every other move is refused with 409', { skip }, async () => {
  const f = await submitted();
  // One application per (from, to) pair so the pairs run in parallel without sharing state.
  // The shortlist limit (item 9) is tested in shortlisting.test.js; here it is lifted so only transition rules apply.
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { shortlist_size: 1000 } });
  const pairs = APPLICATION_STATUSES.flatMap(from => ADMIN_SET_STATUSES.map(to => ({ from, to, id: `${f.application}-${from}-${to}` })));
  await db.collection('applications').insertMany(pairs.map(p => ({ _id: p.id, challenge_id: f.challenge, student_id: p.id, status: p.from })));
  for (let i = 0; i < pairs.length; i += 16) await Promise.all(pairs.slice(i, i + 16).map(async ({ from, to, id }) => {
    const res = await setStatus(f, to, f.adminCookie, id), ok = STATUS_TRANSITIONS[from].includes(to);
    assert.equal(res.status, ok ? 200 : 409, `${from} -> ${to}`);
    if (!ok) assert.match(res.body.error, /cannot move from/);
  }));
});

test('admin cannot set student or lifecycle statuses, nor unknown ones', { skip }, async () => {
  const f = await submitted();
  for (const status of ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED', 'WITHDRAWN', 'PENDING', 'APPLIED', '', 'shortlisted']) assert.equal((await setStatus(f, status)).status, 400, status);
  assert.equal((await api(`/admin/applications/missing/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'UNDER_REVIEW' } })).status, 404);
  assert.equal(await notes(f), 0);
});

test('companies and students cannot set any status (decision D2)', { skip }, async () => {
  const f = await submitted();
  for (const outcome of ['SHORTLISTED', 'SELECTED', 'NOT_SELECTED']) {
    const res = await api(`/company/applications/${f.application}/decision`, { method: 'POST', cookie: f.companyCookie, body: { outcome } });
    assert.equal(res.status, 403); assert.equal(res.body.code, 'PERMISSION_DENIED');
  }
  for (const cookie of [f.companyCookie, f.studentCookie, null]) for (const status of ADMIN_SET_STATUSES) { const code = (await setStatus(f, status, cookie)).status; assert.ok([401, 403].includes(code), `${status} got ${code}`); }
  const a = await db.collection('applications').findOne({ _id: f.application });
  assert.equal(a.status, 'SUBMITTED'); assert.equal(a.candidate_outcome, undefined); assert.equal(await notes(f), 0);
});

test('concurrent conflicting changes: exactly one wins, one notification', { skip }, async () => {
  const f = await submitted();
  assert.equal((await setStatus(f, 'UNDER_REVIEW')).status, 200);
  const results = await Promise.all([setStatus(f, 'SHORTLISTED'), setStatus(f, 'NOT_SHORTLISTED'), setStatus(f, 'SHORTLISTED')]);
  assert.equal(results.filter(r => r.status === 200).length, 1);
  assert.equal(results.filter(r => r.status === 409).length, 2);
  assert.equal(await notes(f), 2); assert.equal(await audits(f), 2);
});
