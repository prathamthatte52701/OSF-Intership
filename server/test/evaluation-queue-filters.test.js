import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';

// §3 Module 1, §5 Submissions queue screen: name-or-ID search, date range, sort, and the Item 1
// Super-Admin-only CSV export using the same filters as the queue.
const { db, api, admin } = await adminHarness();

async function submitted() {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  const s = await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: frdWork });
  assert.equal(s.status, 200, s.text);
  return { ...f, submissionCode: s.body.submission.submissionCode, submittedAt: s.body.submission.submittedAt };
}

test('search matches a Submission ID prefix as well as the student name', async () => {
  const f = await submitted(), boss = await admin();
  await db.collection('students').updateOne({ _id: f.student }, { $set: { full_name: 'Prefix Search Student' } });
  const byCode = await api(`/admin/evaluations?search=${f.submissionCode.slice(0, 6)}`, { cookie: boss.cookie });
  assert.equal(byCode.status, 200);
  assert.ok(byCode.body.evaluations.some(r => r.id === f.application), 'Submission ID prefix matches');
  const byName = await api('/admin/evaluations?search=Prefix%20Search%20Student', { cookie: boss.cookie });
  assert.ok(byName.body.evaluations.some(r => r.id === f.application), 'student name still matches');
  const byNothing = await api('/admin/evaluations?search=no-such-thing-at-all', { cookie: boss.cookie });
  assert.ok(!byNothing.body.evaluations.some(r => r.id === f.application));
});

test('a submitted-at date range narrows the queue; an unparsable date is rejected, not silently ignored', async () => {
  const f = await submitted(), boss = await admin();
  const day = new Date(f.submittedAt);
  const from = new Date(day.getTime() - 86400000).toISOString().slice(0, 10);
  const to = new Date(day.getTime() + 86400000).toISOString().slice(0, 10);
  const inRange = await api(`/admin/evaluations?challengeId=${f.challenge}&from=${from}&to=${to}`, { cookie: boss.cookie });
  assert.equal(inRange.body.total, 1);
  const future = new Date(day.getTime() + 2 * 86400000).toISOString().slice(0, 10);
  const outOfRange = await api(`/admin/evaluations?challengeId=${f.challenge}&from=${future}`, { cookie: boss.cookie });
  assert.equal(outOfRange.body.total, 0);
  assert.equal((await api('/admin/evaluations?from=not-a-date', { cookie: boss.cookie })).status, 400);
  assert.equal((await api(`/admin/evaluations?from=${to}&to=${from}`, { cookie: boss.cookie })).status, 400, 'end before start is rejected');
});

test('sort and dir are validated and change the order; defaults stay unchanged', async () => {
  const boss = await admin();
  const first = await submitted();
  const second = await submitted();
  await db.collection('applications').updateOne({ _id: first.application }, { $set: { updated_at: '2020-01-01T00:00:00.000Z' } });
  await db.collection('applications').updateOne({ _id: second.application }, { $set: { updated_at: '2022-01-01T00:00:00.000Z' } });
  const ids = r => r.body.evaluations.map(e => e.id).filter(id => [first.application, second.application].includes(id));
  const byDefault = await api('/admin/evaluations', { cookie: boss.cookie });
  assert.deepEqual(ids(byDefault), [second.application, first.application], 'default stays updatedAt desc');
  const ascending = await api('/admin/evaluations?dir=asc', { cookie: boss.cookie });
  assert.deepEqual(ids(ascending), [first.application, second.application]);
  const bySubmitted = await api('/admin/evaluations?sort=submittedAt&dir=asc', { cookie: boss.cookie });
  assert.deepEqual(ids(bySubmitted), [first.application, second.application]);
  assert.equal((await api('/admin/evaluations?sort=nope', { cookie: boss.cookie })).status, 400);
  assert.equal((await api('/admin/evaluations?dir=nope', { cookie: boss.cookie })).status, 400);
});

test('the export is reachable only by Super Admin and returns exactly the rows the same filters show', async () => {
  const f = await submitted(), boss = await admin(), manager = await admin('OSF_ADMIN'), evaluator = await admin('EVALUATOR');
  const filters = `challengeId=${f.challenge}`;
  for (const other of [manager, evaluator]) {
    const res = await api(`/admin/evaluations/export.csv?${filters}`, { cookie: other.cookie });
    assert.equal(res.status, 403); assert.equal(res.body.code, 'PERMISSION_DENIED');
  }
  assert.equal((await api(`/admin/evaluations/export.csv?${filters}`)).status, 401);
  const list = await api(`/admin/evaluations?${filters}`, { cookie: boss.cookie });
  const csv = await api(`/admin/evaluations/export.csv?${filters}`, { cookie: boss.cookie });
  assert.equal(csv.status, 200);
  assert.equal(csv.text.split('\r\n').length - 1, list.body.evaluations.length, 'same filtered row count');
  assert.match(csv.text, new RegExp(f.submissionCode));
  assert.match(csv.text.split('\r\n')[0], /Submission ID.*Student.*Challenge.*Company.*Submitted at.*Status.*Evaluator.*Total score.*Outcome/);
  assert.equal(await db.collection('audit_logs').countDocuments({ action: 'export.admin', resource_id: 'evaluations' }), 1);
});
