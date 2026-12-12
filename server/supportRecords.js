import express from 'express';
import { InputError } from './validation.js';
import { buildStudentProfile } from './repositories/mongo/student.js';
import { createApplicationsRepo } from './repositories/mongo/applications.js';
import { companyProfileView } from './repositories/mongo/auth.js';
import { challengeResponse } from './workflow.js';
import { privateRequestView } from './consent.js';
import { submissionView } from './osfEvaluation.js';
import { osfEvaluationView } from './osfScores.js';
import { scoredRubricSnapshot, scoreRevisionView } from './osfScoreHistory.js';
import { shortlistCandidates } from './shortlist.js';
import { sendSubmissionFile } from './platform.js';
import { roundView } from './crossQuestions.js';
import { companyEvaluationView } from './companyStage.js';
import { COMPANY_STAGE_STATUSES, STATUS_LABELS } from './applicationStatus.js';
import { effectiveDeadline } from './workflowRules.js';
import { isRestrictedChallenge, PUBLICATION_FIELDS } from './supportLinks.js';

// Contact & Investigation Panel §3C–§3F: one loader per record, used by its route and by the investigation view.
// Loaders only read. The existing list reads that expire overdue work are deliberately not used here.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function challengeRef(challenge, id = challenge?._id) {
  if (!challenge) return { id: id ?? null, title: null, state: 'NOT_FOUND' };
  return isRestrictedChallenge(challenge) ? { id: challenge._id, title: null, state: 'RESTRICTED' } : { id: challenge._id, title: challenge.role_title ?? null, state: 'RESOLVED' };
}
const byId = rows => new Map(rows.map(row => [row._id, row]));
// Forwarded to the company: shortlisted by OSF, or anywhere in the company stage after it.
const FORWARDED = Object.freeze(['SHORTLISTED', ...COMPANY_STAGE_STATUSES]);
const NOTIFICATION_LIMIT = 50;

export const restricted = () => new InputError('This record is restricted for this role.', 403, { code: 'RESTRICTED' });

// "Authorized score information": marks, totals and outcome. The evaluator's written rationale is internal text,
// and feedback the student has not been sent is a draft, so neither leaves OSF through this panel.
// Feedback has a state, so "where is my feedback?" can be answered without revealing a draft.
export const feedbackState = view => view.studentFeedbackPublished ? 'PUBLISHED' : view.studentFeedback?.trim() ? 'DRAFT_NOT_PUBLISHED' : 'NOT_WRITTEN';
const authorizedScore = view => view && { ...view, scores: view.scores.map(({ rationale: _rationale, ...score }) => score),
  studentFeedback: view.studentFeedbackPublished ? view.studentFeedback : null, studentFeedbackState: feedbackState(view) };

// Audit values are stored snake_case; the API answers in camelCase and drops internal text.
const INTERNAL_KEY = /^(internal_?notes|candidate_?notes|rationale)$/i;
function auditValue(value, drop = []) {
  if (Array.isArray(value)) return value.map(item => auditValue(item, drop));
  if (!value || typeof value !== 'object') return value ?? null;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !INTERNAL_KEY.test(key) && !drop.includes(key))
    .map(([key, child]) => [key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()), auditValue(child, drop)]));
}

export function recordLoaders(conn) {
  const C = name => conn.db.collection(name), submissions = createApplicationsRepo(conn);

  // §2 and §5.4: the notifications the platform stored for this student or company, newest first.
  async function notifications(role, accountId) {
    const rows = await C('notifications').find({ role, account_id: accountId }).sort({ created_at: -1, _id: 1 }).limit(NOTIFICATION_LIMIT).toArray();
    return rows.map(n => ({ id: n._id, event: n.event, message: n.message, destination: n.destination ?? null, createdAt: n.created_at, readAt: n.read_at ?? null }));
  }

  // §3C. Statuses and cross-question rounds are exactly what the student sees; OSF's internal evaluation is §3F.
  async function student(id) {
    const row = await C('students').findOne({ _id: id });
    if (!row) return null;
    const [profile, account, applications] = await Promise.all([
      buildStudentProfile(conn, id, { privateFields: true }),
      C('student_users').findOne({ _id: row.account_id }, { projection: { email: 1, account_status: 1 } }),
      C('applications').find({ student_id: id }).sort({ applied_at: -1, _id: 1 }).toArray(),
    ]);
    const ids = applications.map(a => a._id);
    const challenges = byId(await C('challenges').find({ _id: { $in: applications.map(a => a.challenge_id) } }, { projection: { role_title: 1, company_id: 1, overall_deadline: 1, ...PUBLICATION_FIELDS } }).toArray());
    const companies = byId(await C('companies').find({ _id: { $in: [...challenges.values()].map(c => c.company_id) } }, { projection: { company_name: 1 } }).toArray());
    const [submitted, rounds] = await Promise.all([
      C('submissions').find({ application_id: { $in: ids }, submitted_at: { $ne: null } }, { projection: { application_id: 1, submission_code: 1, submitted_at: 1 } }).toArray(),
      C('cross_questions').find({ application_id: { $in: ids } }).sort({ round: 1 }).toArray(),
    ]);
    return {
      profile, account: account ? { email: account.email, accountStatus: account.account_status } : null, updatedAt: row.updated_at ?? row.created_at ?? null,
      notifications: await notifications('student', id),
      accountHistory: await entries(row.account_id),
      applications: await Promise.all(applications.map(async a => {
        const challenge = challenges.get(a.challenge_id), company = companies.get(challenge?.company_id), submission = submitted.find(s => s.application_id === a._id);
        const own = rounds.filter(q => q.application_id === a._id);
        return {
          applicationId: a._id, challenge: challengeRef(challenge, a.challenge_id), company: { id: challenge?.company_id ?? null, name: company?.company_name ?? null },
          status: a.status, statusLabel: STATUS_LABELS[a.status] ?? a.status, appliedAt: a.applied_at ?? null, acceptedAt: a.accepted_at ?? null, startedAt: a.started_at ?? null,
          individualDeadline: effectiveDeadline(a, challenge), statusChangedAt: a.status_changed_at ?? null,
          submissionId: submission?.submission_code ?? null, submittedAt: submission?.submitted_at ?? null,
          submissionVersions: (await submissions.listVersions(a._id)).map(v => ({ version: v.version, submittedAt: v.submittedAt })),
          crossQuestions: own.map(q => roundView(q, a, own.at(-1).round)),
          companyEvaluation: companyEvaluationView(a, company?.company_name),
        };
      })),
    };
  }

  // §3D. A student appears here by name only. Their restricted fields stay behind the consent flow: this shows
  // that an access request exists and how it was decided, never the released values.
  async function company(id) {
    const row = await C('companies').findOne({ _id: id });
    if (!row) return null;
    const [user, history, challenges, requests] = await Promise.all([
      C('users').findOne({ company_id: id }, { projection: { email_verified: 1 } }),
      C('approval_history').find({ company_id: id }).sort({ created_at: -1 }).toArray(),
      C('challenges').find({ company_id: id }).sort({ created_at: -1, _id: 1 }).toArray(),
      C('private_data_requests').find({ company_id: id }).sort({ created_at: -1 }).toArray(),
    ]);
    const published = challenges.filter(c => !isRestrictedChallenge(c));
    const applications = await C('applications').find({ challenge_id: { $in: published.map(c => c._id) } }).sort({ applied_at: -1, _id: 1 }).toArray();
    const students = byId(await C('students').find({ _id: { $in: applications.map(a => a.student_id) } }, { projection: { full_name: 1 } }).toArray());
    return {
      id: row._id, profile: companyProfileView(row, user),
      approval: { status: row.approval_status || 'PENDING_APPROVAL', reason: row.approval_reason || '', changedAt: row.approval_changed_at ?? null,
        history: history.map(h => ({ previousStatus: h.previous_status, newStatus: h.new_status, reason: h.reason || '', actorRole: h.actor_role, createdAt: h.created_at })) },
      publishedChallenges: published.map(challengeResponse),
      applicants: await Promise.all(applications.map(async a => {
        const evaluation = await submissions.getEvaluation(a._id);
        return { applicationId: a._id, challengeId: a.challenge_id, student: { id: a.student_id, name: students.get(a.student_id)?.full_name ?? null },
          status: a.status, outcome: a.candidate_outcome ?? null, appliedAt: a.applied_at ?? null, forwarded: FORWARDED.includes(a.status),
          companyEvaluation: companyEvaluationView(a, row.company_name),
          // Only feedback the company actually published; its drafts and private notes are not read.
          submittedFeedback: evaluation && 'feedback' in evaluation ? evaluation : null };
      })),
      privateDataRequests: requests.map(privateRequestView),
      notifications: await notifications('company', id),
    };
  }

  // §3E. A draft is not a published challenge and stays closed.
  async function challenge(id) {
    const row = await C('challenges').findOne({ _id: id });
    if (!row) return null;
    if (isRestrictedChallenge(row)) throw restricted();
    const [company, applications] = await Promise.all([
      C('companies').findOne({ _id: row.company_id }, { projection: { company_name: 1 } }),
      C('applications').find({ challenge_id: id }).sort({ applied_at: -1, _id: 1 }).toArray(),
    ]);
    const students = byId(await C('students').find({ _id: { $in: applications.map(a => a.student_id) } }, { projection: { full_name: 1 } }).toArray());
    const codes = new Map((await C('submissions').find({ application_id: { $in: applications.map(a => a._id) }, submitted_at: { $ne: null } }, { projection: { application_id: 1, submission_code: 1 } }).toArray()).map(x => [x.application_id, x.submission_code]));
    return {
      history: await entries(id),
      challenge: challengeResponse(row), company: { id: row.company_id, name: company?.company_name ?? null },
      students: applications.map(a => ({ applicationId: a._id, student: { id: a.student_id, name: students.get(a.student_id)?.full_name ?? null }, status: a.status, submissionId: codes.get(a._id) ?? null })),
    };
  }

  // A submitted piece of work, named by its Submission ID or by the application it belongs to. Drafts are not records yet.
  async function submitted(reference) {
    const row = await C('submissions').findOne({ $or: [{ submission_code: String(reference).toUpperCase() }, { application_id: reference }], submitted_at: { $ne: null } });
    const application = row && await C('applications').findOne({ _id: row.application_id });
    return application ? { row, application } : null;
  }
  async function context(application) {
    const challenge = await C('challenges').findOne({ _id: application.challenge_id });
    const [company, student] = await Promise.all([
      C('companies').findOne({ _id: challenge?.company_id }, { projection: { company_name: 1 } }),
      C('students').findOne({ _id: application.student_id }, { projection: { full_name: 1 } }),
    ]);
    return { challenge: challengeRef(challenge, application.challenge_id), company: { id: challenge?.company_id ?? null, name: company?.company_name ?? null },
      student: { id: application.student_id, name: student?.full_name ?? null } };
  }
  const fileOf = ({ row, application }) => row.file_reference ? C('submission_files').findOne({ _id: row.file_reference, application_id: application._id }) : null;

  async function submission(reference) {
    const found = await submitted(reference);
    if (!found) return null;
    const { row, application } = found, file = await fileOf(found);
    return {
      submissionId: row.submission_code ?? null, applicationId: application._id, status: application.status, ...await context(application),
      submission: submissionView(row), file: file ? { id: file._id, name: file.original_name, mimeType: file.mime_type, sizeBytes: file.size_bytes, uploadedAt: file.created_at } : null,
      versions: await submissions.listVersions(application._id),
    };
  }

  // §3F.
  async function evaluation(reference) {
    const found = await submitted(reference);
    if (!found) return null;
    const { row, application } = found;
    const [score, revisions, rounds, evaluator, related] = await Promise.all([
      C('osf_evaluations').findOne({ application_id: application._id }),
      C('osf_score_revisions').find({ application_id: application._id }).sort({ revision: -1 }).toArray(),
      C('cross_questions').find({ application_id: application._id }).sort({ round: 1 }).toArray(),
      application.assigned_evaluator_id ? C('admin_users').findOne({ _id: application.assigned_evaluator_id }, { projection: { full_name: 1, name: 1 } }) : null,
      context(application),
    ]);
    const candidate = (await shortlistCandidates(conn.db, application.challenge_id)).find(c => c.id === application._id);
    const snapshot = score && await scoredRubricSnapshot(conn.db, score);
    return {
      submissionId: row.submission_code ?? null, applicationId: application._id, status: application.status, ...related,
      assignedEvaluator: evaluator ? { id: evaluator._id, name: evaluator.full_name || evaluator.name || 'OSF Admin' } : null,
      submittedAt: row.submitted_at, statusChangedAt: application.status_changed_at ?? null,
      evaluation: authorizedScore(osfEvaluationView(score && { ...score, rubric_snapshot: snapshot })),
      scoreHistory: revisions.map(revision => authorizedScore(scoreRevisionView(revision))),
      crossQuestions: rounds.map(q => roundView(q, application, rounds.at(-1).round)),
      shortlist: { outcome: FORWARDED.includes(application.status) ? 'SHORTLISTED' : application.status === 'NOT_SHORTLISTED' ? 'NOT_SHORTLISTED' : 'PENDING', rank: candidate?.rank ?? null },
      companyEvaluation: companyEvaluationView(application, related.company.name),
    };
  }

  // When each status changed and which role did it. Access entries made by this panel are not record history.
  async function entries(applicationId) {
    const rows = await C('audit_logs').find({ resource_id: applicationId, action: { $not: /^support\./ } }).sort({ created_at: 1, _id: 1 }).toArray();
    const admins = byId(await C('admin_users').find({ _id: { $in: rows.filter(x => x.actor_role === 'admin').map(x => x.actor_id) } }, { projection: { role: 1 } }).toArray());
    return rows.map(x => {
      const drop = x.action === 'shortlist.rank_override' ? ['reason', 'by'] : [], admin = x.actor_role === 'admin' ? admins.get(x.actor_id) : null;
      return { id: x._id, action: x.action, at: x.created_at, actorRole: x.actor_role, adminRole: admin ? admin.role ?? 'SUPER_ADMIN' : null,
        previousValue: auditValue(x.previous_value, drop), newValue: auditValue(x.new_value, drop) };
    });
  }
  // An application with nothing submitted still has a history; it is named by its application ID.
  async function history(reference) {
    const found = await submitted(reference), application = found?.application ?? await C('applications').findOne({ _id: reference });
    return application && { submissionId: found?.row.submission_code ?? null, applicationId: application._id, entries: await entries(application._id) };
  }

  async function submissionFile(reference) {
    const found = await submitted(reference);
    return found && { file: await fileOf(found), applicationId: found.application._id };
  }

  return { student, company, challenge, submission, evaluation, entries, history, submissionFile };
}

export function createSupportRecordRouter({ conn, supportAuth, recordView }) {
  const r = express.Router(), load = recordLoaders(conn);
  const found = (record, name) => { if (!record) throw new InputError(`${name} record not found.`, 404); return record; };

  // Opening a student, company, submission or evaluation record is recorded once; a miss records nothing.
  r.get('/support/students/:id', supportAuth, route(async (req, res) => {
    const student = found(await load.student(req.params.id), 'Student');
    await recordView(req, 'student', 'student', req.params.id);
    res.json({ student });
  }));
  r.get('/support/companies/:id', supportAuth, route(async (req, res) => {
    const company = found(await load.company(req.params.id), 'Company');
    await recordView(req, 'company', 'company', company.id);
    res.json({ company });
  }));
  r.get('/support/challenges/:id', supportAuth, route(async (req, res) => {
    res.json(found(await load.challenge(req.params.id), 'Challenge'));
  }));
  r.get('/support/submissions/:id', supportAuth, route(async (req, res) => {
    const record = found(await load.submission(req.params.id), 'Submission');
    await recordView(req, 'submission', 'application', record.applicationId);
    res.json(record);
  }));
  // The same checked file serving the submission routes use elsewhere.
  r.get('/support/submissions/:id/file', supportAuth, route(async (req, res) => {
    const record = found(await load.submissionFile(req.params.id), 'Submission');
    if (record.file) await recordView(req, 'submission_file', 'application', record.applicationId);
    sendSubmissionFile(res, record.file);
  }));
  r.get('/support/submissions/:id/evaluation', supportAuth, route(async (req, res) => {
    const record = found(await load.evaluation(req.params.id), 'Submission');
    await recordView(req, 'evaluation', 'application', record.applicationId);
    res.json(record);
  }));
  r.get('/support/submissions/:id/history', supportAuth, route(async (req, res) => {
    const record = found(await load.history(req.params.id), 'Submission');
    await recordView(req, 'history', 'application', record.applicationId);
    res.json(record);
  }));
  return r;
}
