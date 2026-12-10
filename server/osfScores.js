import { DEFAULT_OSF_CRITERIA } from './osfRubric.js';
import { weightedScore } from './workflowRules.js';
import { InputError } from './validation.js';

export const OSF_SCORE_MAXIMUM = 100;
const LEGACY_COLUMNS = ['solution_quality', 'relevance', 'student_contribution'];
export function currentOsfScore(e) {
  if (!e || e.score_schema_version === 2) return e;
  const scores = LEGACY_COLUMNS.map((key, i) => ({ criterionId: String(i + 1), marks: e[key], rationale: '' }));
  return { ...e, criterion_scores: scores.map(s => ({ criterion_id: s.criterionId, marks: s.marks, rationale: s.rationale })),
    weighted_total: weightedScore(DEFAULT_OSF_CRITERIA, scores, true), rubric_revision: 0, score_revision: 1, score_schema_version: 2 };
}
export const osfScoreSummary = e => {
  const state = currentOsfScore(e);
  return state ? { total: state.weighted_total, maximum: OSF_SCORE_MAXIMUM, outcome: state.outcome, evaluatedAt: state.evaluated_at } : null;
};
// Internal evaluator notes are for personnel authorized to see them (Contact Panel §3F): a caller must ask.
export const osfEvaluationView = (e, { includeInternalNotes = false } = {}) => {
  const state = currentOsfScore(e);
  return state ? { ...osfScoreSummary(state), scores: state.criterion_scores.map(s => ({ criterionId: s.criterion_id, marks: s.marks, rationale: s.rationale })),
    rubricRevision: state.rubric_revision, rubricSnapshot: state.rubric_snapshot ?? null, ...(includeInternalNotes ? { internalNotes: state.internal_notes || '' } : {}), evaluatedBy: state.evaluated_by, revision: state.score_revision,
    studentFeedback: state.student_feedback || '', studentFeedbackPublished: state.student_feedback_published === true, studentFeedbackPublishedAt: state.student_feedback_published_at ?? null } : null;
};

// Additive upgrade: retain every original column and a complete original-document archive.
// A new score revision sequence starts at 1; the retired revision counter is preserved.
export async function upgradeLegacyOsfScore(db, id, opts = {}) {
  const collection = db.collection('osf_evaluations'), old = await collection.findOne({ _id: id }, opts);
  if (!old || old.score_schema_version === 2) return old;
  const additions = ['criterion_scores', 'weighted_total', 'rubric_revision', 'score_revision', 'legacy_evaluation'];
  if (old.score_schema_version !== undefined || additions.some(k => Object.hasOwn(old, k))) throw new InputError('This legacy evaluation needs migration review; no existing data was overwritten.', 409);
  const next = currentOsfScore(old);
  const patch = Object.fromEntries([...additions.filter(k => k !== 'legacy_evaluation'), 'score_schema_version'].map(k => [k, next[k]]));
  patch.legacy_evaluation = old;
  await collection.updateOne({ _id: id, score_schema_version: { $exists: false } }, { $set: patch }, opts);
  return { ...old, ...patch };
}
