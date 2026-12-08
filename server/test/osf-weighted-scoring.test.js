import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
import { defaultOsfScore } from '../testSupport/osfScore.js';
import { migrateOsfScores } from '../scripts/migrate-osf-scores.js';
const { conn, db, api } = await adminHarness();
const rubric = [{ name: 'Correctness', maximumMarks: 20, weightage: 70 }, { name: 'Clarity', maximumMarks: 5, weightage: 30 }];
const customScore = { rubricRevision: 1, scores: [{ criterionId: '1', marks: 15, rationale: 'Most cases work correctly.' }, { criterionId: '2', marks: 2.5, rationale: 'The explanation needs more detail.' }], outcome: 'RECOMMEND_SHORTLIST', internalNotes: 'Internal only.' };
async function submitted() {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: frdWork })).status, 200);
  return f;
}
const configure = f => api(`/admin/challenges/${f.challenge}/osf-rubric`, { method: 'PUT', cookie: f.adminCookie, body: { criteria: rubric } });
const save = (f, body) => api(`/admin/evaluations/${f.application}`, { method: 'PUT', cookie: f.adminCookie, body });

test('an existing challenge scores its independent weighted OSF rubric end to end out of 100', async () => {
  const f = await submitted(), companyRubric = (await db.collection('challenges').findOne({ _id: f.challenge })).evaluation_criteria;
  assert.equal((await configure(f)).status, 200);
  const detail = await api(`/admin/evaluations/${f.application}`, { cookie: f.adminCookie });
  assert.deepEqual(detail.body.criteria.map(c => c.name), ['Correctness', 'Clarity']);
  assert.equal(detail.body.maximum, 100);
  const saved = await save(f, customScore); assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.body.evaluation.total, 67.5); assert.equal(saved.body.evaluation.maximum, 100);
  assert.deepEqual(saved.body.evaluation.scores, customScore.scores);
  assert.equal((await api(`/admin/evaluations?challengeId=${f.challenge}`, { cookie: f.adminCookie })).body.evaluations[0].evaluation.total, 67.5);
  assert.equal((await api(`/admin/applications/${f.application}/status`, { method: 'POST', cookie: f.adminCookie, body: { status: 'UNDER_REVIEW' } })).status, 200);
  const board = await api(`/admin/challenges/${f.challenge}/shortlist`, { cookie: f.adminCookie });
  assert.equal(board.body.candidates[0].evaluation.total, 67.5); assert.equal(board.body.candidates[0].evaluation.maximum, 100);
  assert.deepEqual((await db.collection('challenges').findOne({ _id: f.challenge })).evaluation_criteria, companyRubric);
  assert.equal(await db.collection('evaluations').countDocuments({ application_id: f.application }), 0);
});

test('rubric scoring rejects missing/duplicate/out-of-range criteria, invalid rationales and stale rubric revisions', async () => {
  const f = await submitted(); await configure(f);
  for (const scores of [customScore.scores.slice(0, 1), [customScore.scores[0], customScore.scores[0]], [{ ...customScore.scores[0], marks: 21 }, customScore.scores[1]], [null], customScore.scores.map(s => ({ ...s, rationale: 'x'.repeat(1001) }))]) {
    const r = await save(f, { ...customScore, scores }); assert.equal(r.status, 400, r.text);
  }
  assert.equal(await db.collection('osf_evaluations').countDocuments({ application_id: f.application }), 0);
  assert.equal((await save(f, customScore)).status, 200);
  const before = await db.collection('osf_evaluations').findOne({ application_id: f.application });
  await configure(f);
  const stale = await save(f, customScore); assert.equal(stale.status, 409); assert.match(stale.body.error, /rubric changed/);
  assert.deepEqual(await db.collection('osf_evaluations').findOne({ application_id: f.application }), before);
});

test('legacy OSF migration is additive, idempotent and preserves the original row through later saves', async () => {
  const f = await submitted();
  const original = { _id: `legacy-${f.application}`, application_id: f.application, challenge_id: f.challenge, solution_quality: 8, relevance: 7, student_contribution: 9, total: 24, revision: 7,
    outcome: 'RECOMMEND_SHORTLIST', internal_notes: 'Original notes.', evaluated_by: f.admin, evaluated_at: '2026-12-01T12:00:00.000Z', extra_original_data: 'Retain me.' };
  await db.collection('osf_evaluations').insertOne(original);
  const read = await api(`/admin/evaluations/${f.application}`, { cookie: f.adminCookie });
  assert.equal(read.status, 200); assert.equal(read.body.evaluation.total, 80); assert.equal(read.body.evaluation.revision, 1);
  assert.deepEqual(await db.collection('osf_evaluations').findOne({ _id: original._id }), original, 'GET never migrates');
  assert.deepEqual(await migrateOsfScores(conn), { changed: 1 });
  const migrated = await db.collection('osf_evaluations').findOne({ _id: original._id });
  for (const key of Object.keys(original)) assert.deepEqual(migrated[key], original[key], key);
  assert.deepEqual(migrated.legacy_evaluation, original);
  assert.equal(migrated.score_revision, 1); assert.equal(migrated.weighted_total, 80);
  assert.deepEqual(migrated.criterion_scores.map(s => [s.criterion_id, s.marks, s.rationale]), [['1', 8, ''], ['2', 7, ''], ['3', 9, '']]);
  assert.deepEqual(await migrateOsfScores(conn), { changed: 0 });
  assert.deepEqual(await db.collection('osf_evaluations').findOne({ _id: original._id }), migrated);
  const saved = await save(f, defaultOsfScore([10, 10, 10], { internalNotes: 'New notes.' }));
  assert.equal(saved.status, 200, saved.text); assert.equal(saved.body.evaluation.revision, 2); assert.equal(saved.body.evaluation.total, 100);
  const latest = await db.collection('osf_evaluations').findOne({ _id: original._id });
  assert.deepEqual(latest.legacy_evaluation, original); assert.equal(latest.total, 24); assert.equal(latest.revision, 7);
});
