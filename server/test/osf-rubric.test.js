import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { resolveOsfRubric } from '../osfRubric.js';
const { db, api, admin } = await adminHarness();
const custom = [{ name: 'Correctness', description: 'Solution behaves correctly.', maximumMarks: 20, weightage: 70 }, { name: 'Explanation', maximumMarks: 5, weightage: 30 }];

test('default OSF rubric resolves without writes and only Super Admin may read/configure its separate storage', async () => {
  const f = await workflowFixture(db), boss = await admin();
  const path = `/admin/challenges/${f.challenge}/osf-rubric`;
  const before = await db.collection('challenges').findOne({ _id: f.challenge });
  const initial = await api(path, { cookie: boss.cookie }); assert.equal(initial.status, 200);
  assert.equal(initial.body.rubric.isDefault, true); assert.equal(initial.body.rubric.revision, 0);
  const defaults = initial.body.rubric.criteria;
  assert.deepEqual(defaults.map(c => c.name), ['Solution Quality', 'Relevance', 'Student Contribution']);
  assert.ok(defaults.every(c => c.maximumMarks === 10 && c.weightage === 100 / 3));
  assert.equal(defaults.reduce((sum, c) => sum + c.weightage, 0), 100);
  assert.deepEqual(await db.collection('challenges').findOne({ _id: f.challenge }), before, 'default read must not seed data');
  for (const role of ['EVALUATOR', 'OSF_ADMIN']) {
    const u = await admin(role);
    for (const method of ['GET', 'PUT']) assert.equal((await api(path, { method, cookie: u.cookie, ...(method === 'PUT' ? { body: { criteria: custom } } : {}) })).status, 403);
  }
  const configured = await api(path, { method: 'PUT', cookie: boss.cookie, body: { criteria: custom } });
  assert.equal(configured.status, 200, configured.text); assert.equal(configured.body.rubric.revision, 1);
  assert.deepEqual(configured.body.rubric.criteria.map(c => c.name), ['Correctness', 'Explanation']);
  assert.deepEqual((await db.collection('challenges').findOne({ _id: f.challenge })).evaluation_criteria, before.evaluation_criteria);
  assert.equal((await api(`/company/challenges/${f.challenge}`, { cookie: f.companyCookie })).text.includes('osf_rubric'), false);
  const edited = await api(path, { method: 'PUT', cookie: boss.cookie, body: { criteria: [{ name: 'Revised criterion', maximumMarks: 100, weightage: 100 }] } });
  assert.equal(edited.status, 200, 'OSF rubric stays editable after applications exist'); assert.equal(edited.body.rubric.revision, 2);
  assert.equal((await resolveOsfRubric(db, f.challenge)).criteria[0].name, 'Revised criterion');
  assert.equal(await db.collection('evaluations').countDocuments({}), 0, 'company evaluation storage untouched');
});

test('OSF rubric uses shared validation for complete weights, bounded marks and malformed criteria', async () => {
  const f = await workflowFixture(db), boss = await admin();
  for (const criteria of [[], [null], [{ ...custom[0], weightage: 99 }], [{ ...custom[0], maximumMarks: 0, weightage: 100 }], [{ ...custom[0], maximumMarks: 10001, weightage: 100 }]]) {
    const r = await api(`/admin/challenges/${f.challenge}/osf-rubric`, { method: 'PUT', cookie: boss.cookie, body: { criteria } });
    assert.equal(r.status, 400, r.text);
  }
  assert.equal((await resolveOsfRubric(db, f.challenge)).isDefault, true);
  assert.equal((await api('/admin/challenges/missing/osf-rubric', { cookie: boss.cookie })).status, 404);
});
