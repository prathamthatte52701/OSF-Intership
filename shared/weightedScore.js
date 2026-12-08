// One weighting implementation for company scoring, OSF scoring and the admin's live total.
// The server supplies its existing InputError constructor; the browser needs no server modules.
export function weightedScore(rubric, scores, publish, ErrorType = Error) {
  if (!Array.isArray(scores) || scores.length > rubric.length) throw new ErrorType('Invalid criterion scores.');
  const ids = new Set(); let total = 0;
  for (const score of scores) {
    if (!score || typeof score !== 'object' || Array.isArray(score)) throw new ErrorType('Invalid criterion scores.');
    const c = rubric.find(c => c.id === score.criterionId);
    if (!c || ids.has(c.id) || typeof score.marks !== 'number' || !Number.isFinite(score.marks) || score.marks < 0 || score.marks > c.maximumMarks) throw new ErrorType('Invalid or duplicate criterion score.');
    ids.add(c.id); total += score.marks / c.maximumMarks * c.weightage;
  }
  if (publish && ids.size !== rubric.length) throw new ErrorType('Score every criterion before publishing.');
  return Math.round(total * 10000) / 10000;
}
