import { InputError } from './validation.js';

// Single application status vocabulary. client/src/ui/applicationStatus.js mirrors this list (checked by test).
// "Available" belongs to the challenge, not the application, so it is not here.
export const APPLICATION_STATUSES = Object.freeze([
  'PENDING', 'ACCEPTED', 'REJECTED', 'IN_PROGRESS', 'SUBMITTED', 'WITHDRAWN', 'EXPIRED',
  'UNDER_REVIEW', 'CROSS_QUESTIONING', 'SHORTLISTED', 'NOT_SHORTLISTED',
  'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED',
]);
// Retired spellings and the status each one now means. Only the migration script reads this.
export const LEGACY_APPLICATION_STATUSES = Object.freeze({ APPLIED: 'PENDING' });

// FRD section 10: Submitted -> Under Review -> Cross-Questioning (if required) -> Shortlisted / Not Shortlisted
// -> Company Evaluation -> Final Outcome. Statuses after SUBMITTED are set only by OSF (admin), decision D2.
export const OSF_STAGE_STATUSES = Object.freeze(['UNDER_REVIEW', 'CROSS_QUESTIONING', 'SHORTLISTED', 'NOT_SHORTLISTED']);
export const COMPANY_STAGE_STATUSES = Object.freeze(['PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED']);
export const ADMIN_SET_STATUSES = Object.freeze([...OSF_STAGE_STATUSES, ...COMPANY_STAGE_STATUSES]);
const COMPANY_DECISIONS = ['UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED'];
export const STATUS_TRANSITIONS = Object.freeze({
  PENDING: ['ACCEPTED', 'REJECTED', 'WITHDRAWN'],
  ACCEPTED: ['IN_PROGRESS', 'WITHDRAWN', 'EXPIRED'],
  IN_PROGRESS: ['SUBMITTED', 'EXPIRED'],
  SUBMITTED: ['UNDER_REVIEW'],
  UNDER_REVIEW: ['CROSS_QUESTIONING', 'SHORTLISTED', 'NOT_SHORTLISTED'],
  CROSS_QUESTIONING: ['UNDER_REVIEW', 'SHORTLISTED', 'NOT_SHORTLISTED'],
  SHORTLISTED: ['PENDING_COMPANY_EVALUATION'],
  PENDING_COMPANY_EVALUATION: COMPANY_DECISIONS,
  UNDER_COMPANY_REVIEW: COMPANY_DECISIONS.filter(s => s !== 'UNDER_COMPANY_REVIEW'),
  FURTHER_DISCUSSION_REQUIRED: COMPANY_DECISIONS.filter(s => s !== 'FURTHER_DISCUSSION_REQUIRED'),
  REJECTED: [], WITHDRAWN: [], EXPIRED: [], NOT_SHORTLISTED: [], SELECTED: [], NOT_SELECTED: [],
});

export const STATUS_LABELS = Object.freeze({
  PENDING: 'Pending', ACCEPTED: 'Accepted', REJECTED: 'Rejected', IN_PROGRESS: 'In progress', SUBMITTED: 'Submitted',
  WITHDRAWN: 'Withdrawn', EXPIRED: 'Expired', UNDER_REVIEW: 'Under review', CROSS_QUESTIONING: 'Questions to answer',
  SHORTLISTED: 'Selected for company evaluation', NOT_SHORTLISTED: 'Not shortlisted', PENDING_COMPANY_EVALUATION: 'With the company',
  UNDER_COMPANY_REVIEW: 'Company reviewing', FURTHER_DISCUSSION_REQUIRED: 'Discussion needed', SELECTED: 'Selected', NOT_SELECTED: 'Not selected',
});
const MESSAGES = {
  ACCEPTED: 'You accepted the challenge. Your workspace is ready.',
  REJECTED: 'Your application was not accepted.',
  IN_PROGRESS: 'Your challenge is in progress.',
  SUBMITTED: 'Your work was submitted to OSF for evaluation.',
  WITHDRAWN: 'Your application was withdrawn.',
  EXPIRED: 'Your task deadline passed before submission.',
  UNDER_REVIEW: 'OSF is reviewing your submission.',
  CROSS_QUESTIONING: 'OSF has questions about your submission. Answer them before the response deadline.',
  SHORTLISTED: 'You were selected for company evaluation. Your profile and submission were forwarded to the company.',
  NOT_SHORTLISTED: 'You were not shortlisted for company evaluation this time.',
  PENDING_COMPANY_EVALUATION: 'Your work is with the company for evaluation.',
  UNDER_COMPANY_REVIEW: 'The company is reviewing your work.',
  FURTHER_DISCUSSION_REQUIRED: 'The company would like a further discussion. OSF will contact you with details.',
  SELECTED: 'Congratulations, you were selected.',
  NOT_SELECTED: 'You were not selected for this opportunity.',
};
// Outcomes the consent flow already reads; kept in step so private-data requests keep their existing gate.
const OUTCOME_FIELD = { SHORTLISTED: 'SHORTLISTED', SELECTED: 'SELECTED', NOT_SELECTED: 'NOT_SELECTED' };

// A seat remains held after delivery, including negative OSF/company outcomes.
export const SEAT_HOLDING_STATUSES = Object.freeze(['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED', ...OSF_STAGE_STATUSES, ...COMPANY_STAGE_STATUSES]);

export function assertStatusTransition(from, to) {
  if (!APPLICATION_STATUSES.includes(to)) throw new InputError('Choose a valid application status.', 400, { fields: { status: 'Choose a valid application status.' } });
  if (!(STATUS_TRANSITIONS[from] || []).includes(to)) throw new InputError(`An application cannot move from ${STATUS_LABELS[from] || from} to ${STATUS_LABELS[to]}.`, 409);
}

// The one guarded path for a status change: checks the transition, applies it only if nobody changed the
// application meanwhile, and writes exactly one audit row and one student notification (FRD section 11).
export async function changeApplicationStatus({ db, g }, id, to, actor, opts = {}, extra = {}) {
  const apps = db.collection('applications');
  const a = await apps.findOne({ _id: id }, opts);
  if (!a) throw new InputError('Application not found.', 404);
  assertStatusTransition(a.status, to);
  const ts = new Date().toISOString(), revision = (a.status_revision || 0) + 1;
  const set = { status: to, status_revision: revision, status_changed_at: ts, updated_at: ts, ...extra };
  if (OUTCOME_FIELD[to]) set.candidate_outcome = OUTCOME_FIELD[to];
  const hit = await apps.updateOne({ _id: id, status: a.status, status_revision: a.status_revision ?? null }, { $set: set, $push: { status_history: { from: a.status, to, at: ts, by: actor.role } } }, opts);
  if (!hit.matchedCount) throw new InputError('This application changed while you were working. Reload and try again.', 409);
  if (SEAT_HOLDING_STATUSES.includes(a.status) && ['WITHDRAWN', 'EXPIRED'].includes(to)) {
    await db.collection('challenges').updateOne({ _id: a.challenge_id, accepted_count: { $gt: 0 } }, { $inc: { accepted_count: -1 } }, opts);
  }
  await g.audit(actor, 'application.status', id, { from: a.status, to,
    previous_value: Object.fromEntries(Object.keys(set).map(key => [key, a[key] ?? null])), new_value: set }, opts);
  await g.notify('student', a.student_id, 'APPLICATION_STATUS', `${id}:status:${revision}`, MESSAGES[to], `/student/applications/${id}`, opts);
  return { ...a, ...set };
}
