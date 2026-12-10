import express from 'express';
import { InputError } from './validation.js';
import { buildStudentProfile } from './repositories/mongo/student.js';
import { createApplicationsRepo } from './repositories/mongo/applications.js';
import { roundView } from './crossQuestions.js';
import { companyEvaluationView } from './companyStage.js';
import { STATUS_LABELS } from './applicationStatus.js';
import { effectiveDeadline } from './workflowRules.js';
import { isRestrictedChallenge } from './supportLinks.js';

// Contact & Investigation Panel §3C–§3F: one loader per record, used by its route and by the investigation view.
// Loaders only read. The existing list reads that expire overdue work are deliberately not used here.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function challengeRef(challenge, id = challenge?._id) {
  if (!challenge) return { id: id ?? null, title: null, state: 'NOT_FOUND' };
  return isRestrictedChallenge(challenge) ? { id: challenge._id, title: null, state: 'RESTRICTED' } : { id: challenge._id, title: challenge.role_title ?? null, state: 'RESOLVED' };
}
const byId = rows => new Map(rows.map(row => [row._id, row]));

export function recordLoaders(conn) {
  const C = name => conn.db.collection(name), submissions = createApplicationsRepo(conn);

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
    const challenges = byId(await C('challenges').find({ _id: { $in: applications.map(a => a.challenge_id) } }, { projection: { role_title: 1, status: 1, company_id: 1, overall_deadline: 1 } }).toArray());
    const companies = byId(await C('companies').find({ _id: { $in: [...challenges.values()].map(c => c.company_id) } }, { projection: { company_name: 1 } }).toArray());
    const [submitted, rounds] = await Promise.all([
      C('submissions').find({ application_id: { $in: ids }, submitted_at: { $ne: null } }, { projection: { application_id: 1, submission_code: 1, submitted_at: 1 } }).toArray(),
      C('cross_questions').find({ application_id: { $in: ids } }).sort({ round: 1 }).toArray(),
    ]);
    return {
      profile, account: account ? { email: account.email, accountStatus: account.account_status } : null, updatedAt: row.updated_at ?? row.created_at ?? null,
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

  return { student };
}

export function createSupportRecordRouter({ conn, supportAuth }) {
  const r = express.Router(), load = recordLoaders(conn);
  const found = (record, name) => { if (!record) throw new InputError(`${name} record not found.`, 404); return record; };

  r.get('/support/students/:id', supportAuth, route(async (req, res) => {
    res.json({ student: found(await load.student(req.params.id), 'Student') });
  }));
  return r;
}
