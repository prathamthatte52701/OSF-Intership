import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';

// §3 Module 2, §5 Submission review screen: left panel includes the student profile. OSF-internal
// (privateFields: true), scoped by the same Loop 1 evaluator-visibility rule as every other route here.
const { db, api, admin } = await adminHarness();

async function submitted(name) {
  const f = await workflowFixture(db);
  await db.collection('students').updateOne({ _id: f.student }, { $set: { full_name: name, college: 'Private College', about: 'Private about text' } });
  await db.collection('student_skills').insertOne({ _id: `sk-${f.student}`, student_id: f.student, skill: 'Node' });
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: frdWork })).status, 200);
  return f;
}

test('the full OSF-internal student profile is returned, scoped by evaluator visibility', async () => {
  const f = await submitted('Profile Student'), boss = await admin(), other = await admin('EVALUATOR');
  const res = await api(`/admin/evaluations/${f.application}/student`, { cookie: boss.cookie });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.profile.fullName, 'Profile Student');
  assert.equal(res.body.profile.college, 'Private College');
  assert.equal(res.body.profile.about, 'Private about text');
  assert.deepEqual(res.body.profile.skills, ['Node']);
  assert.ok(Array.isArray(res.body.profile.projects));

  await db.collection('applications').updateOne({ _id: f.application }, { $set: { assigned_evaluator_id: other.id } });
  const unassigned = await admin('EVALUATOR');
  assert.equal((await api(`/admin/evaluations/${f.application}/student`, { cookie: unassigned.cookie })).status, 404, 'hidden from an evaluator not assigned to this one');
  assert.equal((await api(`/admin/evaluations/${f.application}/student`, { cookie: other.cookie })).status, 200, 'visible to the assigned evaluator');
  assert.equal((await api(`/admin/evaluations/${f.application}/student`)).status, 401);
  assert.equal((await api('/admin/evaluations/missing/student', { cookie: boss.cookie })).status, 404);
});
