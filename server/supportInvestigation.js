import express from 'express';
import { InputError } from './validation.js';
import { ADMIN_ROLES } from './governance.js';
import { COMPANY_STAGE_STATUSES, OSF_STAGE_STATUSES, STATUS_LABELS, STATUS_TRANSITIONS } from './applicationStatus.js';
import { openFor } from './crossQuestions.js';
import { effectiveDeadline } from './workflowRules.js';
import { submissionWork } from './platform.js';
import { submissionView } from './osfEvaluation.js';
import { contactRequestView } from './contactRequests.js';
import { isRestrictedChallenge, linkResolver } from './supportLinks.js';
import { recordLoaders } from './supportRecords.js';

// Contact & Investigation Panel §3G: the related records in one view, what stored data shows is wrong with them,
// and which stage and team own the follow-up. Findings only: nothing here corrects or offers to correct a record.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Statuses that can only be reached with submitted work, and statuses that cannot have any.
const NEEDS_WORK = Object.freeze(['SUBMITTED', ...OSF_STAGE_STATUSES, ...COMPANY_STAGE_STATUSES]);
const BEFORE_WORK = Object.freeze(['PENDING', 'ACCEPTED', 'IN_PROGRESS', 'REJECTED', 'WITHDRAWN', 'EXPIRED']);
const AWAITING_WORK = Object.freeze(['ACCEPTED', 'IN_PROGRESS', 'EXPIRED']);
const REQUIRED_WORK = Object.freeze(['projectTitle', 'solutionDescription', 'approach', 'finalResults', 'individualContribution']);
const DECIDERS = Object.freeze(['OSF_ADMIN', 'SUPER_ADMIN']);

const source = (type, id, timestamp) => ({ type, id, timestamp: timestamp ?? null });
const section = (type, id, timestamp, data) => ({ source: source(type, id, timestamp), data });
const label = status => STATUS_LABELS[status] ?? status;

function missingFields(submission, allowsTeam) {
  try { submissionWork(submissionView(submission), { allowsTeam }); return []; }
  catch (error) { return Object.keys(error.fields ?? {}).filter(key => REQUIRED_WORK.includes(key)); }
}

// The deadline an unsubmitted application has missed, if it has missed one: the student's own task deadline, else
// the challenge's. A suspended challenge is frozen and its deadlines are moved on resume.
function lapsedDeadline(application, challenge) {
  if (!challenge || challenge.status === 'SUSPENDED') return null;
  const at = effectiveDeadline(application, challenge) ?? challenge.overall_deadline ?? null;
  return application.status === 'EXPIRED' || Date.parse(at) <= Date.now() ? { at } : null;
}

// The first thing in the recorded history that the status machine says cannot have happened.
function historyProblem(application) {
  const steps = application.status_history ?? [];
  for (const [i, step] of steps.entries()) {
    if (!(STATUS_TRANSITIONS[step.from] ?? []).includes(step.to)) return { at: step.at, text: `The history records a move from ${label(step.from)} to ${label(step.to)}, which is not an allowed change.` };
    if (i && steps[i - 1].to !== step.from) return { at: step.at, text: `The history jumps from ${label(steps[i - 1].to)} to ${label(step.from)} with no recorded change between them.` };
  }
  const last = steps.at(-1);
  return last && last.to !== application.status ? { at: last.at, text: `The status is ${label(application.status)}, but the last recorded change was to ${label(last.to)}.` } : null;
}

export function findings({ request, links, application, challenge, submission, evaluation, rounds, entries }) {
  const out = [], add = (type, code, explanation, record, timestamp) => out.push({ type, code, explanation, record, timestamp: timestamp ?? null });
  for (const key of ['student', 'company', 'challenge', 'submission']) {
    if (links[key].state === 'NOT_FOUND') add('MISSING_LINK', 'LINKED_RECORD_NOT_FOUND', `The request names the ${key} ${links[key].id}, which does not exist.`, { type: 'contact_request', id: request._id }, request.created_at);
  }
  if (!application) return out;
  const own = { type: 'application', id: application._id }, work = submission && { type: 'submission', id: submission.submission_code ?? submission._id };
  const disagreeing = [['student', request.student_id, application.student_id], ['challenge', request.challenge_id, application.challenge_id], ['company', request.company_id, challenge?.company_id]]
    .filter(([key, named, actual]) => named && actual && named !== actual && links[key].state !== 'NOT_FOUND').map(([key]) => key);
  if (disagreeing.length) add('INCONSISTENT_STATUS', 'REQUEST_LINKS_DISAGREE', `The request names a different ${disagreeing.join(' and ')} from the one its submission or application belongs to. The records shown are the application's.`, { type: 'contact_request', id: request._id }, request.created_at);

  if (!submission && NEEDS_WORK.includes(application.status)) add('INCONSISTENT_STATUS', 'STATUS_WITHOUT_SUBMISSION', `The status is ${label(application.status)}, but no work was ever submitted.`, own, application.status_changed_at);
  else if (submission && BEFORE_WORK.includes(application.status)) add('INCONSISTENT_STATUS', 'SUBMISSION_WITH_EARLIER_STATUS', `Work was submitted, but the status is still ${label(application.status)}.`, own, submission.submitted_at);
  else if (!submission && AWAITING_WORK.includes(application.status)) {
    const lapsed = lapsedDeadline(application, challenge);
    if (lapsed) add('EXPIRED_DEADLINE', 'DEADLINE_PASSED_WITHOUT_SUBMISSION', 'The deadline for this task passed and no work was submitted.', own, lapsed.at);
    else add('MISSING_LINK', 'APPLICATION_WITHOUT_SUBMISSION', 'No work has been submitted for this application.', own, application.applied_at);
  }

  const published = entries.find(e => e.action === 'osf_evaluation.feedback_publish');
  if (published && !evaluation) add('INCONSISTENT_STATUS', 'FEEDBACK_WITHOUT_EVALUATION', 'Feedback was published to the student, but no evaluation is stored.', own, published.at);
  else if (submission && !evaluation) add('MISSING_LINK', 'SUBMISSION_WITHOUT_EVALUATION', 'The submission has no stored OSF evaluation.', work, submission.submitted_at);

  const history = application.status_history ?? [];
  if (COMPANY_STAGE_STATUSES.includes(application.status) && history.length && !history.some(step => step.to === 'SHORTLISTED')) {
    add('INCONSISTENT_STATUS', 'COMPANY_STAGE_WITHOUT_SHORTLIST', `The status is ${label(application.status)}, but the student was never shortlisted.`, own, application.status_changed_at);
  } else {
    const problem = historyProblem(application);
    if (problem) add('INCONSISTENT_STATUS', 'STATUS_HISTORY_MISMATCH', problem.text, own, problem.at);
  }

  // openFor() decides whether a round can still be answered; asked of each round on its own, that is its deadline.
  // A round OSF ended before its deadline was not the student's to miss.
  const closedByOsf = round => history.some(step => step.from === 'CROSS_QUESTIONING' && step.at >= round.created_at && step.at < round.response_deadline);
  for (const round of rounds) {
    if (!round.submitted_at && !closedByOsf(round) && !openFor(round, { status: 'CROSS_QUESTIONING' }, round.round)) add('EXPIRED_DEADLINE', 'CROSS_QUESTIONS_UNANSWERED', `Cross-question round ${round.round} passed its response deadline with no answer.`, { type: 'cross_question', id: round._id }, round.response_deadline);
  }

  // The team setting can change after work is handed in; a challenge edited since then cannot show what was required.
  if (evaluation?.student_feedback?.trim() && evaluation.student_feedback_published !== true) add('INCOMPLETE_RECORD', 'DRAFT_NOT_PUBLISHED', 'Feedback was written for the student but has not been published to them.', { type: 'osf_evaluation', id: application._id }, evaluation.evaluated_at);

  const missing = submission ? missingFields(submission, Boolean(challenge?.allows_team) && !(challenge.updated_at > submission.submitted_at)) : [];
  if (missing.length) add('INCOMPLETE_RECORD', 'SUBMISSION_FIELDS_MISSING', `The submitted work is missing: ${missing.join(', ')}.`, work, submission.submitted_at);
  return out;
}

// Who follows up, read from the record's own state. The admin roles are those the Admin Panel allows to act on it.
export function followUp({ application, challenge, rounds, company }) {
  const step = (stage, owner, adminRoles, basis) => ({ stage, owner, adminRoles: [...adminRoles], basis });
  if (!application) {
    const approval = company?.approval.status;
    return approval && approval !== 'APPROVED' ? step('COMPANY_APPROVAL', 'OSF', DECIDERS, `Company approval status ${approval}`) : step('UNDETERMINED', null, [], 'No application is linked to this request');
  }
  const { status } = application, basis = `Application status ${status}`;
  if (['PENDING', 'ACCEPTED', 'IN_PROGRESS'].includes(status)) {
    return status !== 'PENDING' && lapsedDeadline(application, challenge) ? step('CLOSED', 'OSF', DECIDERS, `${basis}, task deadline passed`) : step('STUDENT_WORK', 'STUDENT', [], basis);
  }
  if (['SUBMITTED', 'UNDER_REVIEW'].includes(status)) return step('OSF_EVALUATION', 'OSF', ADMIN_ROLES, basis);
  if (status === 'CROSS_QUESTIONING') {
    const latest = rounds.at(-1), waiting = latest && !latest.submitted_at && openFor(latest, application, latest.round);
    return step('CROSS_QUESTIONING', waiting ? 'STUDENT' : 'OSF', waiting ? [] : ADMIN_ROLES, basis);
  }
  if (status === 'SHORTLISTED' || COMPANY_STAGE_STATUSES.includes(status) && !['SELECTED', 'NOT_SELECTED'].includes(status)) return step('COMPANY_STAGE', 'OSF', DECIDERS, basis);
  if (['NOT_SHORTLISTED', 'SELECTED', 'NOT_SELECTED'].includes(status)) return step('DECIDED', 'OSF', DECIDERS, basis);
  return step('CLOSED', 'OSF', DECIDERS, basis);
}

export function createSupportInvestigationRouter({ conn, supportAuth, recordView }) {
  const r = express.Router(), C = name => conn.db.collection(name), load = recordLoaders(conn);

  // The one application a request is about: its submission, or else the student's application for its challenge.
  async function subject(request, links) {
    if (links.submission.state === 'RESOLVED') {
      const row = await C('submissions').findOne({ submission_code: request.submission_id });
      return C('applications').findOne({ _id: row.application_id });
    }
    const studentId = links.student.state === 'RESOLVED' ? request.student_id : request.requester_type === 'STUDENT' ? links.requester.id : null;
    return studentId && request.challenge_id ? C('applications').findOne({ student_id: studentId, challenge_id: request.challenge_id }) : null;
  }

  async function investigate(request) {
    const links = (await linkResolver(conn.db, [request]))(request), application = await subject(request, links);
    // The application's own records win, so one view never mixes two; then the named links; then the requester.
    const resolved = key => links[key].state === 'RESOLVED' ? links[key].id : null;
    const challengeId = application?.challenge_id ?? resolved('challenge') ?? (links.challenge.state === 'RESTRICTED' ? links.challenge.id : null);
    const challengeRow = challengeId ? await C('challenges').findOne({ _id: challengeId }) : null;
    const studentId = application?.student_id ?? resolved('student') ?? (request.requester_type === 'STUDENT' ? links.requester.id : null);
    const companyId = (application ? challengeRow?.company_id : null) ?? resolved('company') ?? (request.requester_type === 'COMPANY' ? links.requester.id : null) ?? challengeRow?.company_id ?? null;

    const [student, company, challenge, submitted, evaluation, rounds, submissionRow, score, entries] = await Promise.all([
      studentId ? load.student(studentId) : null,
      companyId ? load.company(companyId) : null,
      challengeRow && !isRestrictedChallenge(challengeRow) ? load.challenge(challengeId) : null,
      application ? load.submission(application._id) : null,
      application ? load.evaluation(application._id) : null,
      application ? C('cross_questions').find({ application_id: application._id }).sort({ round: 1 }).toArray() : [],
      application ? C('submissions').findOne({ application_id: application._id, submitted_at: { $ne: null } }) : null,
      application ? C('osf_evaluations').findOne({ application_id: application._id }, { projection: { evaluated_at: 1, student_feedback: 1, student_feedback_published: 1 } }) : null,
      application ? load.entries(application._id) : [],
    ]);

    const event = (name, at, type, id, detail) => ({ event: name, at: at ?? null, source: source(type, id, at), detail });
    const hasStatusEntries = entries.some(e => e.action === 'application.status');
    const timeline = [
      event('request.submitted', request.created_at, 'contact_request', request._id, { subject: request.subject }),
      ...entries.map(e => event(e.action, e.at, 'audit_log', e.id, { actorRole: e.actorRole, adminRole: e.adminRole, previousValue: e.previousValue, newValue: e.newValue })),
      ...(hasStatusEntries ? [] : (application?.status_history ?? []).map(s => event('application.status', s.at, 'application', application._id, { actorRole: s.by, previousValue: { status: s.from }, newValue: { status: s.to } }))),
      ...(submitted?.versions ?? []).map(v => event('submission.version', v.submittedAt, 'submission', submitted.submissionId, { version: v.version })),
      ...rounds.flatMap(q => [event('cross_questions.asked', q.created_at, 'cross_question', q._id, { round: q.round, responseDeadline: q.response_deadline }),
        ...(q.submitted_at ? [event('cross_questions.answered', q.submitted_at, 'cross_question', q._id, { round: q.round })] : [])]),
      ...(student?.notifications ?? []).filter(x => application && x.destination === `/student/applications/${application._id}`)
        .map(x => event('notification', x.createdAt, 'notification', x.id, { message: x.message, readAt: x.readAt })),
    ].sort((a, b) => String(a.at).localeCompare(String(b.at)));

    return {
      requestId: request._id,
      requester: section('contact_request', request._id, request.created_at, { ...contactRequestView(request), links }),
      student: student && section('student', studentId, student.updatedAt, { profile: student.profile, account: student.account, accountHistory: student.accountHistory }),
      // The student's notifications about this application are part of its timeline below.
      company: company && section('company', companyId, company.approval.changedAt ?? company.profile.registeredAt, { profile: company.profile, approval: company.approval }),
      challenge: challengeRow && (isRestrictedChallenge(challengeRow) ? section('challenge', challengeId, null, { state: 'RESTRICTED' })
        : section('challenge', challengeId, challengeRow.updated_at ?? challengeRow.created_at, { challenge: challenge.challenge, company: challenge.company })),
      application: application && section('application', application._id, application.status_changed_at ?? application.applied_at, {
        status: application.status, statusLabel: label(application.status), appliedAt: application.applied_at ?? null, startedAt: application.started_at ?? null,
        individualDeadline: effectiveDeadline(application, challengeRow), statusChangedAt: application.status_changed_at ?? null }),
      submission: submitted && section('submission', submitted.submissionId, submissionRow.submitted_at, submitted),
      evaluation: evaluation && score ? section('osf_evaluation', application._id, score.evaluated_at, evaluation) : null,
      timeline,
      findings: findings({ request, links, application, challenge: challengeRow, submission: submissionRow, evaluation: score, rounds, entries }),
      followUp: followUp({ application, challenge: challengeRow, rounds, company }),
    };
  }

  r.get('/support/investigations/:requestId', supportAuth, route(async (req, res) => {
    const request = await C('contact_requests').findOne({ _id: req.params.requestId });
    if (!request) throw new InputError('Contact request not found.', 404);
    const view = await investigate(request);
    await recordView(req, 'investigation', 'contact_request', request._id);
    res.json(view);
  }));
  return r;
}
