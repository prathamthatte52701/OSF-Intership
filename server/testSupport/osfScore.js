export const defaultOsfScore = (marks = [8, 7, 9], extra = {}) => ({
  rubricRevision: 0,
  scores: marks.map((value, i) => ({ criterionId: String(i + 1), marks: value, rationale: `Criterion ${i + 1} justification.` })),
  outcome: 'RECOMMEND_SHORTLIST', ...extra,
});
export const osfScoreDocument = (marks, total, extra = {}) => ({
  score_schema_version: 2, score_revision: 1, rubric_revision: 0, weighted_total: total,
  criterion_scores: marks.map((value, i) => ({ criterion_id: String(i + 1), marks: value, rationale: `Criterion ${i + 1} justification.` })),
  outcome: 'RECOMMEND_SHORTLIST', ...extra,
});
