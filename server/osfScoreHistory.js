import { newId } from './security.js';
import { InputError } from './validation.js';
import { DEFAULT_OSF_CRITERIA, resolveOsfRubric } from './osfRubric.js';
import { currentOsfScore, OSF_SCORE_MAXIMUM } from './osfScores.js';

export async function scoredRubricSnapshot(db, raw, opts = {}) {
  const e = currentOsfScore(raw);
  if (e.rubric_snapshot) return structuredClone(e.rubric_snapshot);
  if (e.rubric_revision === 0) return { criteria: structuredClone(DEFAULT_OSF_CRITERIA), revision: 0 };
  const current = await resolveOsfRubric(db, e.challenge_id, opts);
  if (current.revision === e.rubric_revision) return { criteria: current.criteria, revision: current.revision };
  // Pre-history weighted rows can recover an earlier configuration from its immutable audit.
  const audit = await db.collection('audit_logs').findOne({ action: 'osf_rubric.configure', resource_id: e.challenge_id, 'new_value.revision': e.rubric_revision }, opts);
  if (!audit?.new_value?.criteria) throw new InputError('The original rubric is unavailable. History needs review before this score can change.', 409);
  return { criteria: audit.new_value.criteria, revision: e.rubric_revision };
}
export const scoreStatesToRetain = raw => [...new Map([...(raw.legacy_evaluation ? [currentOsfScore(raw.legacy_evaluation)] : []), currentOsfScore(raw)].map(e => [e.score_revision, e])).values()];

export async function appendScoreRevision(db, raw, snapshot, opts) {
  const e = currentOsfScore(raw);
  // Item 3: the student feedback text and its publish state are retained in every revision, same
  // as scores — never a separate, unretained feedback history.
  await db.collection('osf_score_revisions').insertOne({ _id: newId(), application_id: e.application_id, challenge_id: e.challenge_id, revision: e.score_revision,
    criterion_scores: structuredClone(e.criterion_scores), weighted_total: e.weighted_total, internal_notes: e.internal_notes || '', outcome: e.outcome,
    student_feedback: e.student_feedback || '', student_feedback_published: e.student_feedback_published === true, student_feedback_published_at: e.student_feedback_published_at ?? null,
    saved_by: e.evaluated_by ?? null, saved_at: e.evaluated_at ?? null, rubric_snapshot: structuredClone(snapshot) }, opts);
}
export async function retainExistingScoreRevisions(db, raw, opts) {
  let added = 0;
  for (const e of scoreStatesToRetain(raw)) {
    if (await db.collection('osf_score_revisions').findOne({ application_id: e.application_id, revision: e.score_revision }, opts)) continue;
    await appendScoreRevision(db, e, await scoredRubricSnapshot(db, e, opts), opts); added++;
  }
  return added;
}
export const scoreRevisionView = (row, { includeInternalNotes = false } = {}) => ({ id: row._id, revision: row.revision,
  scores: row.criterion_scores.map(s => ({ criterionId: s.criterion_id, marks: s.marks, rationale: s.rationale })),
  total: row.weighted_total, maximum: OSF_SCORE_MAXIMUM, ...(includeInternalNotes ? { internalNotes: row.internal_notes } : {}), outcome: row.outcome,
  studentFeedback: row.student_feedback || '', studentFeedbackPublished: row.student_feedback_published === true, studentFeedbackPublishedAt: row.student_feedback_published_at ?? null,
  savedBy: row.saved_by, savedAt: row.saved_at, rubricSnapshot: row.rubric_snapshot });
