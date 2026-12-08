import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { defaultOsfScore } from '../testSupport/osfScore.js';
import { backfillOsfScoreHistory } from '../scripts/backfill-osf-score-history.js';
const { conn, db, api } = await adminHarness();
async function submitted() {
  const f = await workflowFixture(db);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED' } });
  await db.collection('submissions').insertOne({ _id: f.application, application_id: f.application, submitted_at: new Date().toISOString() });
  return f;
}
const configure = (f, name, maximumMarks) => api(`/admin/challenges/${f.challenge}/osf-rubric`, { method: 'PUT', cookie: f.adminCookie, body: { criteria: [{ name, maximumMarks, weightage: 100 }] } });
const score = (revision, marks, note) => ({ rubricRevision: revision, scores: [{ criterionId: '1', marks, rationale: note }], internalNotes: note, outcome: 'RECOMMEND_SHORTLIST' });
const save = (f, body) => api(`/admin/evaluations/${f.application}`, { method: 'PUT', cookie: f.adminCookie, body });

test('every save appends an immutable full score revision with the rubric actually used, even after positional IDs change meaning', async () => {
  const f = await submitted(); await configure(f, 'Original Quality', 20);
  assert.equal((await save(f, score(1, 10, 'First justification.'))).status, 200);
  const first = await db.collection('osf_score_revisions').findOne({ application_id: f.application, revision: 1 });
  assert.equal(first.weighted_total, 50); assert.equal(first.saved_by, f.admin); assert.ok(Number.isFinite(Date.parse(first.saved_at)));
  await configure(f, 'Different Criterion', 5);
  const changed = await save(f, score(2, 4, 'Second justification.')); assert.equal(changed.status, 200, changed.text);
  assert.equal(changed.body.evaluation.total, 80);
  assert.deepEqual(await db.collection('osf_score_revisions').findOne({ _id: first._id }), first);
  const detail = await api(`/admin/evaluations/${f.application}`, { cookie: f.adminCookie });
  assert.deepEqual(detail.body.scoreHistory.map(r => r.revision), [2, 1]);
  const old = detail.body.scoreHistory[1];
  assert.equal(old.rubricSnapshot.criteria[0].name, 'Original Quality'); assert.equal(old.rubricSnapshot.criteria[0].maximumMarks, 20);
  assert.equal(old.scores[0].rationale, 'First justification.'); assert.equal(old.internalNotes, 'First justification.'); assert.equal(old.total, 50); assert.equal(old.outcome, 'RECOMMEND_SHORTLIST');
  assert.equal(detail.body.evaluation.rubricSnapshot.criteria[0].name, 'Different Criterion');
  for (const method of ['PUT', 'PATCH', 'DELETE']) assert.equal((await api(`/admin/evaluations/${f.application}/revisions/${first._id}`, { method, cookie: f.adminCookie, body: { total: 0 } })).status, 404);
});

test('concurrent saves retain each revision exactly once; a failed save changes neither latest nor history', async () => {
  const f = await submitted();
  const saves = await Promise.all([1, 2, 3].map(n => save(f, defaultOsfScore([n, n, n], { internalNotes: `Save ${n}` }))));
  assert.ok(saves.every(r => r.status === 200), JSON.stringify(saves));
  const history = await db.collection('osf_score_revisions').find({ application_id: f.application }).sort({ revision: 1 }).toArray();
  assert.deepEqual(history.map(r => r.revision), [1, 2, 3]);
  assert.deepEqual(history.map(r => r.weighted_total).sort((a, b) => a - b), [10, 20, 30]);
  const latest = await db.collection('osf_evaluations').findOne({ application_id: f.application });
  assert.equal((await save(f, defaultOsfScore([11, 0, 0]))).status, 400);
  assert.deepEqual(await db.collection('osf_evaluations').findOne({ application_id: f.application }), latest);
  assert.deepEqual(await db.collection('osf_score_revisions').find({ application_id: f.application }).sort({ revision: 1 }).toArray(), history);
});

test('history backfill recovers an older rubric from its audit, is idempotent and never fabricates lost revisions', async () => {
  const f = await submitted(); await configure(f, 'Historical Quality', 20); await configure(f, 'Current Criterion', 5);
  await db.collection('osf_evaluations').insertOne({ _id: f.application, application_id: f.application, challenge_id: f.challenge, score_schema_version: 2, score_revision: 4, rubric_revision: 1,
    criterion_scores: [{ criterion_id: '1', marks: 10, rationale: 'Historical rationale.' }], weighted_total: 50, internal_notes: 'Historical notes.', outcome: 'NEEDS_CLARIFICATION', evaluated_by: f.admin, evaluated_at: '2026-12-01T12:00:00.000Z' });
  const result = await backfillOsfScoreHistory(conn); assert.equal(result.revisionsAdded, 1); assert.equal(result.snapshotsAdded, 1);
  const before = { score: await db.collection('osf_evaluations').findOne({ _id: f.application }), app: await db.collection('applications').findOne({ _id: f.application }), rows: await db.collection('osf_score_revisions').find({ application_id: f.application }).toArray() };
  assert.equal(before.rows[0].revision, 4); assert.equal(before.rows[0].rubric_snapshot.criteria[0].name, 'Historical Quality');
  assert.deepEqual(await backfillOsfScoreHistory(conn), { revisionsAdded: 0, snapshotsAdded: 0 });
  assert.deepEqual({ score: await db.collection('osf_evaluations').findOne({ _id: f.application }), app: await db.collection('applications').findOne({ _id: f.application }), rows: await db.collection('osf_score_revisions').find({ application_id: f.application }).toArray() }, before);
});
