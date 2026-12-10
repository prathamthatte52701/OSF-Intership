import { workflowFixture } from './workflowFixture.js';
import { osfScoreDocument } from './osfScore.js';

export const NOTE = 'SENTINEL-INTERNAL-NOTE', COMPANY_NOTE = 'SENTINEL-COMPANY-NOTE', RATIONALE = 'Criterion 1 justification.';
const at = day => `2026-03-${String(day).padStart(2, '0')}T10:00:00.000Z`;

// One application that has been all the way through: submitted, scored with an internal note, cross-questioned,
// shortlisted and with the company. Every field that must not reach support carries a sentinel.
export async function investigatedRecord(db) {
  const f = await workflowFixture(db), code = `OSF-${f.application.slice(0, 8).toUpperCase()}`;
  await db.collection('student_users').updateOne({ _id: f.account }, { $set: { created_at: at(1) } });
  await db.collection('students').updateOne({ _id: f.student }, { $set: { about: 'Builds things.', portfolio_url: 'https://portfolio.example/p', created_at: at(1), updated_at: at(2) } });
  await db.collection('student_skills').insertOne({ _id: `skill-${f.student}`, student_id: f.student, skill: 'Node' });
  await db.collection('student_projects').insertOne({ _id: `project-${f.student}`, student_id: f.student, title: 'Earlier project', description: 'Previous work.', project_url: 'https://work.example/p', created_at: at(1) });
  await db.collection('applications').updateOne({ _id: f.application }, { $set: {
    status: 'PENDING_COMPANY_EVALUATION', accepted_at: at(2), started_at: at(3), status_changed_at: at(12), assigned_evaluator_id: f.admin, candidate_notes: COMPANY_NOTE,
    rank_override: { rank: 2, reason: 'SENTINEL-OVERRIDE-REASON', by: f.admin, at: at(10) },
    status_history: [['ACCEPTED', 'IN_PROGRESS', 3], ['IN_PROGRESS', 'SUBMITTED', 5], ['SUBMITTED', 'UNDER_REVIEW', 6], ['UNDER_REVIEW', 'CROSS_QUESTIONING', 7],
      ['CROSS_QUESTIONING', 'SHORTLISTED', 11], ['SHORTLISTED', 'PENDING_COMPANY_EVALUATION', 12]].map(([from, to, day]) => ({ from, to, at: at(day), by: day === 3 || day === 5 ? 'student' : 'admin' })),
  } });
  const work = { project_title: 'Submitted project', solution_description: 'What it solves.', approach: 'How it was built.', final_results: 'What came out.',
    github_url: 'https://github.com/example/repo', deployed_url: 'https://live.example/app', video_url: null, individual_contribution: null, file_reference: null, supporting_information: 'Notes for OSF.' };
  await db.collection('submissions').insertOne({ _id: `sub-${f.application}`, application_id: f.application, submission_code: code, ...work, submitted_at: at(5), updated_at: at(5) });
  await db.collection('submission_versions').insertOne({ _id: `v1-${f.application}`, application_id: f.application, submission_code: code, version: 1, ...work, submitted_at: at(5) });
  const score = osfScoreDocument([8, 7, 9], 80, { internal_notes: NOTE, student_feedback: 'SENTINEL-DRAFT-FEEDBACK', student_feedback_published: false, evaluated_by: f.admin, evaluated_at: at(9) });
  await db.collection('osf_evaluations').insertOne({ _id: f.application, application_id: f.application, challenge_id: f.challenge, ...score });
  await db.collection('osf_score_revisions').insertOne({ _id: `r1-${f.application}`, application_id: f.application, challenge_id: f.challenge, revision: 1, criterion_scores: score.criterion_scores,
    weighted_total: 80, internal_notes: NOTE, outcome: 'RECOMMEND_SHORTLIST', student_feedback: 'SENTINEL-DRAFT-FEEDBACK', student_feedback_published: false, saved_by: f.admin, saved_at: at(9), rubric_snapshot: null });
  await db.collection('cross_questions').insertOne({ _id: `q1-${f.application}`, application_id: f.application, student_id: f.student, round: 1, questions: [{ id: 'a', text: 'Why this design?' }],
    response_deadline: at(10), answers: { a: 'It was the simplest.' }, submitted_at: at(8), created_by: f.admin, created_at: at(7), updated_at: at(8) });
  return { ...f, code, at };
}

// No support response may contain any of these: internal notes, evaluator rationale, an override reason, an
// unpublished feedback draft, or the company's private notes.
export function assertNothingInternal(assert, response) {
  for (const secret of [NOTE, COMPANY_NOTE, RATIONALE, 'SENTINEL-OVERRIDE-REASON', 'SENTINEL-DRAFT-FEEDBACK']) assert.equal(response.text.includes(secret), false, secret);
  assert.doesNotMatch(response.text, /internal_?notes|candidate_?notes|rationale/i);
}
