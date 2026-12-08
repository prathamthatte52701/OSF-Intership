import { effectiveDeadline } from '../../workflowRules.js';
// MongoDB implementation of the applications repository.
// Collections: applications, submissions, submission_files, evaluations (documents keep SQL column names; `_id` = SQL `id`).
// Uniqueness: applications (challenge_id, student_id), submissions (application_id), evaluations (application_id) are unique indexes.
import { NOCASE } from './ensureIndexes.js';
import { createGovernanceRepo } from './governance.js';
import { changeApplicationStatus } from '../../applicationStatus.js';
import { companyEvaluationView } from '../../companyStage.js';
import { randomBytes } from 'node:crypto';
import { newId } from '../../security.js';

const DUPLICATE = 11000;
const withId = doc => { if (!doc) return undefined; const { _id, ...rest } = doc; return { ...rest, id: _id }; };
const subView = d => d && ({ id: d._id, submissionCode: d.submission_code ?? null, projectTitle: d.project_title ?? null, solutionDescription: d.solution_description ?? null,
  approach: d.approach ?? null, finalResults: d.final_results ?? null, githubUrl: d.github_url ?? null, deployedUrl: d.deployed_url ?? null, videoUrl: d.video_url ?? null,
  individualContribution: d.individual_contribution ?? null, fileReference: d.file_reference ?? null,
  supportingInformation: d.supporting_information ?? null, submittedAt: d.submitted_at ?? null, updatedAt: d.updated_at });
// The nine FRD section 5 fields as stored; a version is a snapshot of exactly these.
const WORK = ['project_title', 'solution_description', 'approach', 'final_results', 'github_url', 'deployed_url', 'video_url', 'individual_contribution', 'file_reference', 'supporting_information'];
const versionView = v => ({ version: v.version, submittedAt: v.submitted_at, ...subView(v), id: undefined, submissionCode: v.submission_code });
// Human-readable, stable Submission ID; uniqueness is enforced by a partial unique index.
const submissionCode = () => `OSF-${randomBytes(5).readUIntBE(0, 5).toString(36).toUpperCase().padStart(8, '0').slice(-8)}`;
const evalView = d => d && d.publication_status === 'PUBLISHED' ? ({ scores: d.scores, weightedTotal: d.weighted_total, feedback: d.feedback ?? null, evaluatedAt: d.evaluated_at }) : null;

export function createApplicationsRepo({ db, client, supportsTransactions }) {
  const governance = createGovernanceRepo({ db, client, supportsTransactions });
  const apps = db.collection('applications');
  const challenges = db.collection('challenges');
  const companies = db.collection('companies');
  const studentsCol = db.collection('students');
  const submissions = db.collection('submissions');
  const files = db.collection('submission_files');
  const evaluations = db.collection('evaluations');

  // Unstarted acceptance expires at the overall deadline; started work uses its effective deadline.
  // Recheck inside the same transaction as status, seat release, audit and notification.
  const isExpired = (a, c, company, now) => c && c.status !== 'SUSPENDED' && company?.approval_status !== 'SUSPENDED' && !company?.suspended_at
    && ((a.status === 'ACCEPTED' && Date.parse(c.overall_deadline) <= now)
      || (a.status === 'IN_PROGRESS' && Date.parse(effectiveDeadline(a, c)) <= now));
  const markExpired = async (id, now = Date.now()) => governance.transaction(async opts => {
    const a = await apps.findOne({ _id: id }, opts);
    if (!a) return null;
    const c = await challenges.findOne({ _id: a.challenge_id }, opts);
    const company = c && await companies.findOne({ _id: c.company_id }, opts);
    if (!isExpired(a, c, company, now)) return a;
    return changeApplicationStatus({ db, g: governance }, id, 'EXPIRED', { role: 'system', id: 'deadline' }, opts);
  });
  // Runs `fn(opts)` in a transaction on a replica set (opts={session}); otherwise plain (opts={}) - each step is itself a conditional/idempotent write.
  async function atomic(fn) {
    if (!supportsTransactions) return fn({});
    const session = client.startSession();
    try {
      let result;
      await session.withTransaction(async () => { result = await fn({ session }); });
      return result;
    } finally { await session.endSession(); }
  }
  // Guard: application must still be IN_PROGRESS/SUBMITTED and before its deadline (single conditional write, atomic by itself).
  async function editable(applicationId, studentId, now, ts, opts) {
    const app = await apps.findOne({ _id:applicationId, student_id:studentId },opts);
    const ch = app && await challenges.findOneAndUpdate({ _id:app.challenge_id, status: { $ne:'SUSPENDED' } }, { $inc:{operation_revision:1} }, { ...opts,returnDocument:'after' });
    if (!ch || !['PUBLISHED','PAUSED','CLOSED'].includes(ch.status) || !effectiveDeadline(app,ch) || Date.parse(effectiveDeadline(app,ch))<=now || !await companies.findOneAndUpdate({_id:ch.company_id,approval_status:'APPROVED'},{$inc:{operation_revision:1}},{...opts,returnDocument:'after'})) return false;
    const iso = new Date(now).toISOString();
    const hit = await apps.updateOne({ _id: applicationId, student_id: studentId, status: { $in: ['IN_PROGRESS', 'SUBMITTED'] }, individual_deadline: { $gt: iso } },
      { $set: { updated_at: ts } }, opts);
    if (hit.matchedCount) return true;
    if (await apps.findOne({ _id: applicationId, status: 'IN_PROGRESS', individual_deadline: { $lte: iso } }, opts)) await changeApplicationStatus({ db, g: governance }, applicationId, 'EXPIRED', { role: 'system', id: 'deadline' }, opts);
    return false;
  }
  async function skillsByStudent(studentIds) {
    const rows = await db.collection('student_skills').find({ student_id: { $in: studentIds } }).collation(NOCASE).sort({ skill: 1 }).toArray();
    const map = new Map();
    for (const r of rows) (map.get(r.student_id) || map.set(r.student_id, []).get(r.student_id)).push(r.skill);
    return map;
  }

  return {
    async isSuspended(challengeId) { const c=await challenges.findOne({_id:challengeId},{projection:{status:1,company_id:1}});return Boolean(c&&(c.status==='SUSPENDED'||await companies.findOne({_id:c.company_id,$or:[{approval_status:'SUSPENDED'},{suspended_at:{$type:'string'}}]},{projection:{_id:1}}))); },
    // Atomic via the unique (challenge_id, student_id) index (duplicate-key => DUPLICATE); no transaction needed for a single insert.
    async apply({ id, challengeId, studentId, now }) {
      const challenge = await challenges.findOne({ _id: challengeId, status: 'PUBLISHED' });
      if (!challenge) return { status: 'NOT_AVAILABLE' };
      if (now < Date.parse(challenge.application_opens_at) || now > Date.parse(challenge.application_closes_at)) return { status: 'WINDOW_CLOSED' };
      const appliedAt = new Date(now).toISOString();
      const deadline = new Date(now + challenge.individual_task_duration_days * 86400000).toISOString();
      try {
        await apps.insertOne({ _id: id, challenge_id: challengeId, student_id: studentId, applied_at: appliedAt, individual_deadline: deadline, status: 'PENDING', created_at: appliedAt, updated_at: appliedAt });
      } catch (error) {
        if (error?.code === DUPLICATE) return { status: 'DUPLICATE' };
        throw error;
      }
      return { status: 'OK', application: { id, challengeId, appliedAt, individualDeadline: deadline, status: 'PENDING' } };
    },
    async getForStudent(id, studentId) { const a=await apps.findOne({ _id: id, student_id: studentId });return a?withId({...a,individual_deadline:effectiveDeadline(a,await challenges.findOne({_id:a.challenge_id}))}):undefined; },
    async getForCompany(id, companyId) {
      const app = await apps.findOne({ _id: id });
      if (!app) return undefined;
      const owns = await challenges.findOne({ _id: app.challenge_id, company_id: companyId }, {});
      return owns ? withId({...app,individual_deadline:effectiveDeadline(app,owns)}) : undefined;
    },
    async markExpired(id, ts) { return markExpired(id, Number.isFinite(Date.parse(ts)) ? Date.parse(ts) : Date.now()); },
    async markInProgress(id, ts) { await apps.updateOne({ _id: id }, { $set: { status: 'IN_PROGRESS', updated_at: ts } }); },
    async hasEvaluation(applicationId) { return Boolean(await evaluations.findOne({ application_id: applicationId }, { projection: { _id: 1 } })); },
    async hasSubmitted(applicationId) { return Boolean(await submissions.findOne({ application_id: applicationId, submitted_at: { $ne: null } }, { projection: { _id: 1 } })); },


    async listForStudent(studentId, now, ts) {
      const docs = await apps.find({ student_id: studentId }).sort({ applied_at: -1 }).toArray();
      const ids = docs.map(d => d._id);
      const chById = new Map((await challenges.find({ _id: { $in: [...new Set(docs.map(d => d.challenge_id))] } }).toArray()).map(c => [c._id, c]));
      const coById = new Map((await companies.find({ _id: { $in: [...new Set([...chById.values()].map(c => c.company_id))] } }, { projection: { company_name: 1,approval_status:1,suspended_at:1 } }).toArray()).map(c => [c._id, c]));
      const subById = new Map((await submissions.find({ application_id: { $in: ids } }).toArray()).map(s => [s.application_id, s]));
      const evById = new Map((await evaluations.find({ application_id: { $in: ids } }).toArray()).map(e => [e.application_id, e]));
      const out = [];
      for (const a of docs) {
        const c = chById.get(a.challenge_id);
        if (!c) continue; // inner-join semantics
        a.individual_deadline=effectiveDeadline(a,c);
        const companySuspended=coById.get(c.company_id)?.approval_status==='SUSPENDED'||Boolean(coById.get(c.company_id)?.suspended_at);
        if (isExpired(a, c, coById.get(c.company_id), now)) {
          const current = await markExpired(a._id, now);
          if (current) Object.assign(a, current, { individual_deadline: effectiveDeadline(current, c) });
        }
        const sub = subById.get(a._id), ev = evById.get(a._id);
        out.push({
          id: a._id, challengeId: a.challenge_id, appliedAt: a.applied_at, individualDeadline: a.individual_deadline,
          status: a.status, updatedAt: a.updated_at, roleTitle: c.role_title, challengeStatus: c.status,
          applicationClosesAt: c.application_closes_at, applicationOpensAt: c.application_opens_at,
          taskSnippet: String(c.task_description ?? '').slice(0, 280), isPaid: Boolean(c.is_paid), compensationDetails: c.compensation_details ?? null,
          individualTaskDurationDays: c.individual_task_duration_days, companyName: coById.get(c.company_id)?.company_name ?? null,companySuspended,
          requiredSkills: c.required_skills || [],
          taskDescription:c.task_description,objective:c.objective??null,allowsTeam:Boolean(c.allows_team),expectedDeliverables:c.expected_deliverables,allowedSubmissionFormats:c.allowed_submission_formats||[],evaluationCriteria:c.evaluation_criteria||[],overallDeadline:c.overall_deadline,startedAt:a.started_at,rejectionReason:a.rejection_reason??null,
          submission: sub ? { submittedAt: sub.submitted_at ?? null } : null,
          evaluation: evalView(ev) || null, outcome: a.candidate_outcome ?? null,
          companyEvaluation: companyEvaluationView(a, coById.get(c.company_id)?.company_name),
        });
      }
      return out;
    },
    async listForChallenge(challengeId, now, ts) {
      const challenge = await challenges.findOne({_id:challengeId});
      const companySuspended=challenge&&Boolean(await companies.findOne({_id:challenge.company_id,$or:[{approval_status:'SUSPENDED'},{suspended_at:{$type:'string'}}]},{projection:{_id:1}}));
      const docs = await apps.find({ challenge_id: challengeId }).sort({ applied_at: -1 }).toArray();
      const studs = new Map((await studentsCol.find({ _id: { $in: docs.map(d => d.student_id) } }).toArray()).map(s => [s._id, s]));
      const ids = docs.map(d => d._id);
      const subById = new Map((await submissions.find({ application_id: { $in: ids } }).toArray()).map(s => [s.application_id, s]));
      const evById = new Map((await evaluations.find({ application_id: { $in: ids } }).toArray()).map(e => [e.application_id, e]));
      const skills = await skillsByStudent([...studs.keys()]);
      const out = [];
      for (const a of docs) {
        a.individual_deadline=effectiveDeadline(a,challenge);
        const s = studs.get(a.student_id);
        if (!s) continue;
        let status = a.status;
        if (!companySuspended && isExpired(a, challenge, null, now)) { const current = await markExpired(a._id, now); if (current) status = current.status; }
        out.push({
          id: a._id, studentId: a.student_id, appliedAt: a.applied_at, individualDeadline: a.individual_deadline, status,
          fullName: s.full_name, outcome: a.candidate_outcome ?? null, internalNotes:a.candidate_notes??'',
          evaluationStatus:evById.get(a._id)?.publication_status??null,weightedTotal:evById.get(a._id)?.publication_status==='PUBLISHED'?evById.get(a._id).weighted_total:null,
          submittedAt: subById.get(a._id)?.submitted_at ?? null, isShortlisted: Boolean(evById.get(a._id)?.is_shortlisted), skills: skills.get(a.student_id) || [],
        });
      }
      return out;
    },

    async getSubmission(applicationId, { submittedOnly = false } = {}) {
      return subView(await submissions.findOne({ application_id: applicationId, ...(submittedOnly ? { submitted_at: { $ne: null } } : {}) })) || null;
    },
    async getEvaluation(applicationId) {
      const d = await evaluations.findOne({ application_id: applicationId });
      return d ? { id: d._id, ...evalView(d) } : null;
    },

    async getFile(applicationId, fileId) { return withId(await files.findOne({ _id: fileId, application_id: applicationId })); },
    async getSubmissionFile(applicationId, { submittedOnly = false } = {}) {
      const sub = await submissions.findOne({ application_id: applicationId, file_reference: { $ne: null }, ...(submittedOnly ? { submitted_at: { $ne: null } } : {}) });
      return sub ? withId(await files.findOne({ _id: sub.file_reference, application_id: applicationId })) : undefined;
    },

    async saveDraft({ id, applicationId, work, ts }) {
      return atomic(async opts => {
      const app = await apps.findOne({_id:applicationId},opts);
      if(!app || !await editable(applicationId,app.student_id,Date.now(),ts,opts))return false;
      const existing = await submissions.findOne({application_id:applicationId},opts);
      if(existing?.submitted_at)return false;
      const update = {
        $set: { ...work, updated_at: ts },
        $setOnInsert: { _id: id, file_reference: null, created_at: ts },
      };
      // Matches only a not-yet-submitted submission (or none: upsert). An already-submitted one makes the upsert collide on the unique index.
      try {
        await submissions.updateOne({ application_id: applicationId, submitted_at: null }, update, { upsert: true,...opts });
        return true;
      } catch (error) {
        if (error?.code === DUPLICATE) return false;
        throw error;
      }
      });
    },
    // FRD section 5. One submission document per application (latest), plus an immutable snapshot in
    // submission_versions whenever the content changes, so earlier work is never overwritten.
    async saveSubmission({ id, applicationId, studentId, work, now, ts }) {
      return atomic(async opts => {
        if (!await editable(applicationId, studentId, now, ts, opts)) return false;
        const current = await submissions.findOne({ application_id: applicationId }, opts);
        const $set = { ...work, submitted_at: ts, updated_at: ts };
        if (!work.file_reference) $set.file_reference = current?.file_reference ?? null; // keep the existing file when none supplied
        const code = current?.submission_code || submissionCode();
        $set.submission_code = code;
        await submissions.updateOne({ application_id: applicationId }, { $set, $setOnInsert: { _id: id, created_at: ts } }, { upsert: true, ...opts });
        const last = await db.collection('submission_versions').find({ application_id: applicationId }, opts).sort({ version: -1 }).limit(1).next();
        const snapshot = Object.fromEntries(WORK.map(k => [k, $set[k] ?? null]));
        if (!last || WORK.some(k => (last[k] ?? null) !== snapshot[k])) {
          await db.collection('submission_versions').insertOne({ _id: newId(), application_id: applicationId, submission_code: code, version: (last?.version || 0) + 1, ...snapshot, submitted_at: ts }, opts);
        }
        const app = await apps.findOne({ _id: applicationId }, opts);
        if (app.status === 'IN_PROGRESS') await changeApplicationStatus({ db, g: governance }, applicationId, 'SUBMITTED', { role: 'student', id: studentId }, opts);
        const challenge = await challenges.findOne({ _id: app.challenge_id }, opts);
        await governance.notify('company', challenge.company_id, 'SUBMISSION', `${applicationId}:${ts}`, 'A participant submitted or updated challenge work.', `/dashboard/applications/${applicationId}`, opts);
        await governance.admins('SUBMISSION_RECEIVED', applicationId, 'A new submission is ready for OSF evaluation.', opts, `/admin/evaluations/${applicationId}`);
        return true;
      });
    },
    async challengeOf(challengeId) { return challenges.findOne({ _id: challengeId }, { projection: { allows_team: 1 } }); },
    async listVersions(applicationId) {
      return (await db.collection('submission_versions').find({ application_id: applicationId }).sort({ version: 1 }).toArray()).map(versionView);
    },
    async saveFile({ fileId, submissionId, applicationId, studentId, storageKey, originalName, mimeType, sizeBytes, now, ts }) {
      return atomic(async opts => {
        if (!await editable(applicationId, studentId, now, ts, opts)) return { ok: false };
        await files.insertOne({ _id: fileId, application_id: applicationId, storage_key: storageKey, original_name: originalName, mime_type: mimeType, size_bytes: sizeBytes, created_at: ts }, opts);
        await submissions.updateOne({ application_id: applicationId }, {
          $set: { file_reference: fileId, updated_at: ts },
          $setOnInsert: { _id: submissionId, github_url: null, deployed_url: null, supporting_information: null, submitted_at: null, created_at: ts },
        }, { upsert: true, ...opts });
        const old = await files.find({ application_id: applicationId, _id: { $ne: fileId } }, opts).toArray();
        if (old.length) await files.deleteMany({ application_id: applicationId, _id: { $ne: fileId } }, opts);
        return { ok: true, replaced: old.map(f => ({ id: f._id, storage_key: f.storage_key })) };
      });
    },
    async saveEvaluation({ id, applicationId, rating, feedback, isShortlisted, evaluatedBy, ts }) {
      await evaluations.updateOne({ application_id: applicationId }, {
        $set: { rating, feedback, is_shortlisted: isShortlisted ? 1 : 0, evaluated_by: evaluatedBy, evaluated_at: ts, updated_at: ts },
        $setOnInsert: { _id: id, created_at: ts },
      }, { upsert: true });
      const d = await evaluations.findOne({ application_id: applicationId });
      return { id: d._id, ...evalView(d) };
    },
  };
}
