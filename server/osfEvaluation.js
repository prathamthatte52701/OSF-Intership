import express from 'express';
import { InputError } from './validation.js';
import { csvCell } from './analytics.js';
import { sendSubmissionFile } from './platform.js';
import { roundView } from './crossQuestions.js';
import { ADMIN_SET_STATUSES, STATUS_TRANSITIONS, changeApplicationStatus } from './applicationStatus.js';
import { osfOnly } from './sessions.js';
import { ADMIN_ROLES, requireRole } from './governance.js';
import { applicationVisibility, lockVisibleApplication } from './adminVisibility.js';
import { createOsfRubricRouter, resolveOsfRubric } from './osfRubric.js';
import { weightedScore } from './workflowRules.js';
import { OSF_SCORE_MAXIMUM, currentOsfScore, osfEvaluationView, osfScoreSummary, upgradeLegacyOsfScore } from './osfScores.js';
import { appendScoreRevision, retainExistingScoreRevisions, scoredRubricSnapshot, scoreRevisionView } from './osfScoreHistory.js';

// Every caller below is an Admin Panel route, which is authorized to read internal evaluator notes.
const WITH_NOTES = Object.freeze({ includeInternalNotes: true });
// FRD section 6, decisions D2/D3: OSF (existing admins) evaluates every submission. OSF scores live in
// their own collection, never in the company-facing `evaluations`, so neither side can leak into the other.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const escaped = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const OSF_OUTCOMES = Object.freeze(['RECOMMEND_SHORTLIST', 'DO_NOT_SHORTLIST', 'NEEDS_CLARIFICATION']);
const EVALUABLE = ['SUBMITTED', 'UNDER_REVIEW', 'CROSS_QUESTIONING'];
const LISTED = Object.freeze(['SUBMITTED', 'UNDER_REVIEW', 'CROSS_QUESTIONING', 'SHORTLISTED', 'NOT_SHORTLISTED',
  'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED']);

export const submissionView = s => s && ({ submissionCode: s.submission_code ?? null, projectTitle: s.project_title ?? null, solutionDescription: s.solution_description ?? null,
  approach: s.approach ?? null, finalResults: s.final_results ?? null, githubUrl: s.github_url ?? null, deployedUrl: s.deployed_url ?? null, videoUrl: s.video_url ?? null,
  individualContribution: s.individual_contribution ?? null, supportingInformation: s.supporting_information ?? null, submittedAt: s.submitted_at ?? null, updatedAt: s.updated_at ?? null });

function scoreInput(body, rubric) {
  if (body?.rubricRevision !== rubric.revision) throw new InputError('The OSF rubric changed. Reload the review and score the current criteria.', 409, { fields: { rubricRevision: 'Reload the current rubric before saving.' } });
  const fields = {}; let total;
  try { total = weightedScore(rubric.criteria, body?.scores, true); } catch (error) { if (!(error instanceof InputError)) throw error; fields.scores = error.message; }
  for (const score of Array.isArray(body?.scores) ? body.scores : []) {
    if (!score || typeof score !== 'object') continue;
    if (typeof score.rationale !== 'string' || !score.rationale.trim() || score.rationale.trim().length > 1000) fields[`scores.${score.criterionId}.rationale`] = 'Give a short rationale of 1–1000 characters.';
  }
  if (!OSF_OUTCOMES.includes(body?.outcome)) fields.outcome = 'Choose an evaluation outcome.';
  const notes = body?.internalNotes ?? '';
  if (typeof notes !== 'string' || notes.trim().length > 5000) fields.internalNotes = 'Internal notes must be 5000 characters or fewer.';
  // Item 3: a draft is saved here, same length ceiling as internal notes; it is never shown to the
  // student until the separate publish action sets student_feedback_published.
  const feedback = body?.studentFeedback ?? '';
  if (typeof feedback !== 'string' || feedback.trim().length > 5000) fields.studentFeedback = 'Student feedback must be 5000 characters or fewer.';
  if (Object.keys(fields).length) throw new InputError('Fix the highlighted fields and save again.', 400, { fields });
  return { scores: body.scores.map(s => ({ criterion_id: s.criterionId, marks: s.marks, rationale: s.rationale.trim() })), total, outcome: body.outcome, internalNotes: notes.trim(), studentFeedback: feedback.trim() };
}

export function createOsfEvaluationRouter({ conn, governance: g, adminAuth, studentAuth, student }) {
  const r = express.Router(), C = name => conn.db.collection(name);
  r.use(createOsfRubricRouter({ conn, governance: g, adminAuth }));
  const guard = [osfOnly, adminAuth];
  r.use('/admin/evaluations', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  const assigneeView = u => u ? { id: u._id, name: u.full_name || u.name || 'OSF Admin' } : null;
  async function assign(req, ids) {
    const id = req.body?.assignedEvaluatorId;
    if (id !== null && (typeof id !== 'string' || !id || id.length > 64)) throw new InputError('Supply an evaluator ID or null to unassign.');
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(x => typeof x !== 'string' || !x || x.length > 64) || new Set(ids).size !== ids.length) throw new InputError('Supply 1–100 distinct application IDs.');
    return g.transaction(async opts => {
      // Touch the assignee so deactivation/role changes cannot race an assignment.
      const evaluator = id === null ? null : await C('admin_users').findOneAndUpdate({ _id: id, account_status: 'ACTIVE', $or: [{ role: { $in: ADMIN_ROLES } }, { role: { $exists: false } }] }, { $inc: { assignment_revision: 1 } }, { ...opts, returnDocument: 'after' });
      if (id !== null && !evaluator) throw new InputError('Choose an active administrator as evaluator.', 409);
      const apps = await C('applications').find({ _id: { $in: ids } }, opts).toArray();
      if (apps.length !== ids.length) throw new InputError('Application not found.', 404);
      for (const a of apps) {
        if ((a.assigned_evaluator_id ?? null) === id) continue;
        await C('applications').updateOne({ _id: a._id }, { $set: { assigned_evaluator_id: id } }, opts);
        await g.audit({ role: 'admin', id: req.admin.id }, 'application.assign_evaluator', a._id, { previous_value: { assigned_evaluator_id: a.assigned_evaluator_id ?? null }, new_value: { assigned_evaluator_id: id } }, opts);
      }
      return apps.map(a => ({ id: a._id, assignedEvaluator: assigneeView(evaluator) }));
    });
  }
  r.post('/admin/evaluations/assign', guard, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => res.json({ applications: await assign(req, req.body?.applicationIds) })));
  r.put('/admin/evaluations/:id/assignee', guard, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => res.json({ applications: await assign(req, [req.params.id]) })));
  r.post('/admin/evaluations/:id/open', guard, route(async (req, res) => {
    const application = await g.transaction(async opts => {
      const a = await C('applications').findOne({ _id: req.params.id, ...applicationVisibility(req.admin) }, opts);
      if (!a) throw new InputError('Submission not found.', 404);
      // Later opens are genuine no-ops: no timestamp, counter, audit or notification write.
      if (a.status !== 'SUBMITTED') return a;
      if (!await C('submissions').findOne({ application_id: a._id, submitted_at: { $ne: null } }, opts)) throw new InputError('Submission not found.', 404);
      return changeApplicationStatus({ db: conn.db, g }, a._id, 'UNDER_REVIEW', { role: 'admin', id: req.admin.id }, opts);
    });
    res.json({ application: { id: application._id, status: application.status, statusRevision: application.status_revision ?? 0, statusChangedAt: application.status_changed_at ?? null } });
  }));

  // Item 1: §5 "Search by name or ID", a date range on the submission, and a sort direction.
  // INTERPRETATION: "ID" means the Submission ID shown in the table; matched by prefix (case-insensitive)
  // so a partial code still finds the row, same spirit as the existing name search.
  function parseSort(q) {
    const sort = q.sort === undefined ? 'updatedAt' : q.sort, dir = q.dir === undefined ? 'desc' : q.dir;
    if (!['updatedAt', 'submittedAt'].includes(sort)) throw new InputError('Choose a valid sort field.', 400, { fields: { sort: 'Choose updatedAt or submittedAt.' } });
    if (!['asc', 'desc'].includes(dir)) throw new InputError('Choose a valid sort direction.', 400, { fields: { dir: 'Choose asc or desc.' } });
    return { field: sort === 'updatedAt' ? 'updated_at' : '_submittedAt', dir: dir === 'asc' ? 1 : -1 };
  }
  function buildQueueStages(req) {
    const q = req.query, text = k => (typeof q[k] === 'string' ? q[k].trim().slice(0, 150) : '');
    const status = text('status');
    if (status && !LISTED.includes(status)) throw new InputError('Choose a valid status filter.', 400, { fields: { status: 'Choose a valid status filter.' } });
    const match = { ...applicationVisibility(req.admin), status: status || { $in: LISTED } };
    if (text('challengeId')) match.challenge_id = text('challengeId');
    if (text('evaluatorId')) match.assigned_evaluator_id = text('evaluatorId') === 'unassigned' ? null : text('evaluatorId');
    // The queue is about submissions, so the date range narrows by submitted_at, not applied_at.
    const submittedRange = {};
    for (const [key, op] of [['from', '$gte'], ['to', '$lte']]) {
      if (!text(key)) continue;
      if (!Number.isFinite(Date.parse(text(key)))) throw new InputError('Invalid date filter.', 400, { fields: { [key]: 'Use a valid date.' } });
      const endOfDay = key === 'to' && /^\d{4}-\d{2}-\d{2}$/.test(text(key)) ? 86400000 - 1 : 0;
      submittedRange[op] = new Date(Date.parse(text(key)) + endOfDay).toISOString();
    }
    if (submittedRange.$gte && submittedRange.$lte && submittedRange.$gte > submittedRange.$lte) throw new InputError('Invalid date range.', 400, { fields: { to: 'The end date must be on or after the start date.' } });
    const stages = [{ $match: match }, { $project: { _id: 1, status: 1, challenge_id: 1, student_id: 1, updated_at: 1, assigned_evaluator_id: 1 } },
      { $lookup: { from: 'submissions', let: { app: '$_id' }, pipeline: [
        { $match: { $expr: { $eq: ['$application_id', '$$app'] }, submitted_at: { $ne: null, ...submittedRange } } },
        { $project: { _id: 1, submission_code: 1, submitted_at: 1 } },
      ], as: '_submitted' } }, { $match: { '_submitted.0': { $exists: true } } },
      { $set: { _submittedAt: { $first: '$_submitted.submitted_at' }, _submissionCode: { $first: '$_submitted.submission_code' } } },
    ];
    const search = text('search');
    if (search) {
      stages.push({ $lookup: { from: 'students', let: { student: '$student_id' }, pipeline: [
        { $match: { $expr: { $eq: ['$_id', '$$student'] }, full_name: { $regex: escaped(search), $options: 'i' } } }, { $project: { _id: 1 } },
      ], as: '_studentMatch' } });
      stages.push({ $match: { $or: [{ '_studentMatch.0': { $exists: true } }, { _submissionCode: { $regex: `^${escaped(search)}`, $options: 'i' } }] } });
    }
    if (['true', 'false'].includes(q.evaluated)) {
      stages.push({ $lookup: { from: 'osf_evaluations', let: { app: '$_id' }, pipeline: [
        { $match: { $expr: { $eq: ['$application_id', '$$app'] } } }, { $project: { _id: 1 } },
      ], as: '_evaluated' } }, { $match: { '_evaluated.0': { $exists: q.evaluated === 'true' } } });
    }
    return stages;
  }

  async function rows(stages, offset, limit, sort) {
    // Keep joins and cardinality on MongoDB. Only the bounded page reaches Node; no global
    // distinct arrays or growing $in query documents. Sort before facet so it may spill to disk.
    const [result = {}] = await C('applications').aggregate([...stages,
      { $sort: { [sort.field]: sort.dir, _id: 1 } },
      { $facet: { metadata: [{ $count: 'total' }], items: [{ $skip: offset }, { $limit: limit },
        { $project: { _id: 1, status: 1, challenge_id: 1, student_id: 1, updated_at: 1, assigned_evaluator_id: 1 } }] } },
    ], { allowDiskUse: true }).toArray();
    const total = result.metadata?.[0]?.total ?? 0, apps = result.items || [];
    const ids = apps.map(a => a._id), byId = (list, key = '_id') => new Map(list.map(x => [x[key], x]));
    const subs = byId(await C('submissions').find({ application_id: { $in: ids } }, { projection: { application_id: 1, submission_code: 1, submitted_at: 1 } }).toArray(), 'application_id');
    const evs = byId(await C('osf_evaluations').find({ application_id: { $in: ids } }, { projection: { application_id: 1, score_schema_version: 1, weighted_total: 1, solution_quality: 1, relevance: 1, student_contribution: 1, outcome: 1, evaluated_at: 1 } }).toArray(), 'application_id');
    const challenges = byId(await C('challenges').find({ _id: { $in: [...new Set(apps.map(a => a.challenge_id))] } }, { projection: { role_title: 1, company_id: 1 } }).toArray());
    const companies = byId(await C('companies').find({ _id: { $in: [...new Set([...challenges.values()].map(c => c.company_id))] } }, { projection: { company_name: 1 } }).toArray());
    const students = byId(await C('students').find({ _id: { $in: apps.map(a => a.student_id) } }, { projection: { full_name: 1 } }).toArray());
    const evaluators = byId(await C('admin_users').find({ _id: { $in: [...new Set(apps.map(a => a.assigned_evaluator_id).filter(Boolean))] } }, { projection: { full_name: 1, name: 1 } }).toArray());
    return { total, rows: apps.map(a => {
      const c = challenges.get(a.challenge_id), s = subs.get(a._id), e = evs.get(a._id);
      return { id: a._id, status: a.status, submissionCode: s?.submission_code ?? null, submittedAt: s?.submitted_at ?? null,
        assignedEvaluator: assigneeView(evaluators.get(a.assigned_evaluator_id)),
        challenge: { id: a.challenge_id, title: c?.role_title ?? null }, company: { id: c?.company_id ?? null, name: companies.get(c?.company_id)?.company_name ?? null },
        student: { id: a.student_id, fullName: students.get(a.student_id)?.full_name ?? null },
        evaluation: osfScoreSummary(e) };
    }) };
  }

  r.get('/admin/evaluations', guard, route(async (req, res) => {
    const q = req.query;
    const page = Math.max(1, Number.parseInt(q.page, 10) || 1), limit = Math.min(100, Math.max(1, Number.parseInt(q.limit, 10) || 25));
    // Every application with submitted work is listed automatically; nothing has to be forwarded by hand.
    const stages = buildQueueStages(req), sort = parseSort(q);
    const result = await rows(stages, (page - 1) * limit, limit, sort);
    res.json({ evaluations: result.rows, total: result.total, page, limit });
  }));

  // Item 1: §5 "export CSV" key action; §2 export reports is Super-Admin-only. The same filters the
  // queue UI applies produce the exported rows — no separate query shape.
  const EXPORT_LIMIT = 5000;
  r.get('/admin/evaluations/export.csv', guard, requireRole('SUPER_ADMIN'), route(async (req, res) => {
    const stages = buildQueueStages(req), sort = parseSort(req.query);
    const result = await rows(stages, 0, EXPORT_LIMIT + 1, sort);
    const truncated = result.total > EXPORT_LIMIT || result.rows.length > EXPORT_LIMIT;
    const table = [['Submission ID', 'Student', 'Challenge', 'Company', 'Submitted at', 'Status', 'Evaluator', 'Total score', 'Outcome']];
    for (const r2 of result.rows.slice(0, EXPORT_LIMIT)) table.push([r2.submissionCode, r2.student.fullName, r2.challenge.title, r2.company.name, r2.submittedAt, r2.status, r2.assignedEvaluator?.name ?? 'Unassigned', r2.evaluation?.total ?? '', r2.evaluation?.outcome ?? '']);
    await g.audit({ role: 'admin', id: req.admin.id }, 'export.admin', 'evaluations', { kind: 'evaluations', filters: req.query, truncated, row_count: table.length - 1 });
    res.set('Cache-Control', 'private, no-store').set('X-Export-Truncated', String(truncated)).set('X-Export-Row-Limit', String(EXPORT_LIMIT)).set('Content-Disposition', `attachment; filename="osf-evaluations${truncated ? '-truncated' : ''}.csv"`).type('text/csv').send(table.map(row => row.map(csvCell).join(',')).join('\r\n'));
  }));

  r.get('/admin/evaluations/:id', guard, route(async (req, res) => {
    const a = await C('applications').findOne({ _id: req.params.id, ...applicationVisibility(req.admin) });
    const sub = a && await C('submissions').findOne({ application_id: a._id, submitted_at: { $ne: null } });
    if (!a || !sub) throw new InputError('Submission not found.', 404);
    const [c, student, e, file, versions, rounds] = await Promise.all([
      C('challenges').findOne({ _id: a.challenge_id }), C('students').findOne({ _id: a.student_id }, { projection: { full_name: 1 } }),
      C('osf_evaluations').findOne({ application_id: a._id }),
      sub.file_reference ? C('submission_files').findOne({ _id: sub.file_reference, application_id: a._id }, { projection: { original_name: 1, mime_type: 1, size_bytes: 1, created_at: 1 } }) : null,
      C('submission_versions').countDocuments({ application_id: a._id }),
      C('cross_questions').find({ application_id: a._id }).sort({ round: 1 }).toArray(),
    ]);
    const company = c && await C('companies').findOne({ _id: c.company_id }, { projection: { company_name: 1 } });
    const evaluator = a.assigned_evaluator_id && await C('admin_users').findOne({ _id: a.assigned_evaluator_id }, { projection: { full_name: 1, name: 1 } });
    const rubric = await resolveOsfRubric(conn.db, a.challenge_id);
    const snapshot = e && await scoredRubricSnapshot(conn.db, e);
    const history = await C('osf_score_revisions').find({ application_id: a._id }).sort({ revision: -1 }).toArray();
    res.json({
      assignedEvaluator: assigneeView(evaluator),
      application: { id: a._id, status: a.status, statusRevision: a.status_revision ?? 0, individualDeadline: a.individual_deadline ?? null, startedAt: a.started_at ?? null,
        companyDisclosed: a.company_disclosed === true, discussionDetails: a.discussion_details ?? null, opportunityDetails: a.opportunity_details ?? null },
      challenge: c ? { id: c._id, title: c.role_title, domain: c.domain ?? null, taskDescription: c.task_description, objective: c.objective ?? null, expectedDeliverables: c.expected_deliverables ?? null, allowsTeam: Boolean(c.allows_team) } : null,
      company: { id: c?.company_id ?? null, name: company?.company_name ?? null },
      student: { id: a.student_id, fullName: student?.full_name ?? null },
      submission: { ...submissionView(sub), versionCount: versions, file: file ? { id: file._id, name: file.original_name, mimeType: file.mime_type, sizeBytes: file.size_bytes, uploadedAt: file.created_at } : null },
      evaluation: osfEvaluationView(e && { ...e, rubric_snapshot: snapshot }, WITH_NOTES),
      scoreHistory: history.map(row => scoreRevisionView(row, WITH_NOTES)),
      crossQuestions: rounds.map(x => roundView(x, a, rounds.at(-1).round)),
      rubric, criteria: rubric.criteria, maximum: OSF_SCORE_MAXIMUM, outcomes: OSF_OUTCOMES,
      evaluable: EVALUABLE.includes(a.status),
      allowedStatuses: (STATUS_TRANSITIONS[a.status] || []).filter(s => ADMIN_SET_STATUSES.includes(s)),
    });
  }));

  // Item 2: §5 review screen left panel includes the student profile. This is the OSF-internal full
  // profile (privateFields: true), never the company-restricted view — a different route on purpose.
  r.get('/admin/evaluations/:id/student', guard, route(async (req, res) => {
    const a = await C('applications').findOne({ _id: req.params.id, ...applicationVisibility(req.admin) }, { projection: { _id: 1, student_id: 1 } });
    if (!a) throw new InputError('Submission not found.', 404);
    res.json({ profile: (await student.buildStudentProfile(a.student_id, { privateFields: true })) ?? null });
  }));

  // Evaluators read the submitted supporting document (same storage checks as the company and student downloads).
  r.get('/admin/evaluations/:id/file', guard, route(async (req, res) => {
    const a = await C('applications').findOne({ _id: req.params.id, ...applicationVisibility(req.admin) }, { projection: { _id: 1 } });
    if (!a) throw new InputError('Submission not found.', 404);
    const sub = await C('submissions').findOne({ application_id: req.params.id, submitted_at: { $ne: null }, file_reference: { $ne: null } });
    sendSubmissionFile(res, sub && await C('submission_files').findOne({ _id: sub.file_reference, application_id: req.params.id }));
  }));

  r.put('/admin/evaluations/:id', guard, route(async (req, res) => {
    const saved = await g.transaction(async opts => {
      const a = await lockVisibleApplication(conn.db, req.params.id, req.admin, opts);
      if (!a || !await C('submissions').findOne({ application_id: a._id, submitted_at: { $ne: null } }, opts)) throw new InputError('Submission not found.', 404);
      if (!EVALUABLE.includes(a.status)) throw new InputError('OSF evaluation is open from submission until the shortlist decision.', 409);
      const rubric = await resolveOsfRubric(conn.db, a.challenge_id, opts), input = scoreInput(req.body, rubric);
      const previous = await C('osf_evaluations').findOne({ application_id: a._id }, opts);
      if (previous) {
        const upgraded = await upgradeLegacyOsfScore(conn.db, previous._id, opts);
        await retainExistingScoreRevisions(conn.db, upgraded, opts);
      }
      const snapshot = { criteria: rubric.criteria, revision: rubric.revision };
      const ts = new Date().toISOString(), total = input.total;
      const doc = await C('osf_evaluations').findOneAndUpdate({ application_id: a._id }, {
        $set: { challenge_id: a.challenge_id, criterion_scores: input.scores, weighted_total: total, rubric_revision: rubric.revision, rubric_snapshot: snapshot, score_schema_version: 2,
          internal_notes: input.internalNotes, outcome: input.outcome, student_feedback: input.studentFeedback, evaluated_by: req.admin.id, evaluated_at: ts },
        $inc: { score_revision: 1 }, $setOnInsert: { _id: a._id, created_at: ts, student_feedback_published: false, student_feedback_published_at: null },
      }, { upsert: true, returnDocument: 'after', ...opts });
      await appendScoreRevision(conn.db, doc, snapshot, opts);
      await g.audit({ role: 'admin', id: req.admin.id }, 'osf_evaluation.save', a._id, { total, outcome: input.outcome, score_revision: doc.score_revision,
        previous_value: previous ? { total: osfScoreSummary(previous).total, outcome: previous.outcome } : null,
        new_value: { total, outcome: input.outcome } }, opts);
      return doc;
    });
    res.json({ evaluation: osfEvaluationView(saved, WITH_NOTES) });
  }));

  // Item 3: the only way a student ever sees feedback. Publishing is scoped by the same
  // applicationVisibility rule as every other evaluator action, and is itself a change, audited
  // with old/new publish state. Unpublishing is not requested by the document and is not built here.
  r.post('/admin/evaluations/:id/feedback/publish', guard, route(async (req, res) => {
    const saved = await g.transaction(async opts => {
      const a = await lockVisibleApplication(conn.db, req.params.id, req.admin, opts);
      if (!EVALUABLE.includes(a.status)) throw new InputError('OSF evaluation is open from submission until the shortlist decision.', 409);
      const previous = await C('osf_evaluations').findOne({ application_id: a._id }, opts);
      if (!previous) throw new InputError('Save an evaluation with feedback before publishing it.', 409);
      const upgraded = currentOsfScore(previous);
      const ts = new Date().toISOString();
      const doc = await C('osf_evaluations').findOneAndUpdate({ _id: previous._id }, { $set: { student_feedback_published: true, student_feedback_published_at: ts } }, { ...opts, returnDocument: 'after' });
      await g.audit({ role: 'admin', id: req.admin.id }, 'osf_evaluation.feedback_publish', a._id,
        { previous_value: { studentFeedbackPublished: upgraded.student_feedback_published === true }, new_value: { studentFeedbackPublished: true } }, opts);
      return doc;
    });
    res.json({ evaluation: osfEvaluationView(saved, WITH_NOTES) });
  }));

  // Item 3 point 7: the student's own read, scoped strictly to their own application, same
  // pattern as GET /student/applications/:id/questions. Published tells true/false, never 404,
  // so the student can distinguish "no feedback yet" from an error.
  r.get('/student/applications/:id/feedback', studentAuth, route(async (req, res) => {
    const a = await C('applications').findOne({ _id: req.params.id, student_id: req.student.student_id }, { projection: { _id: 1 } });
    if (!a) throw new InputError('Application not found.', 404);
    const e = await C('osf_evaluations').findOne({ application_id: a._id, student_feedback_published: true });
    res.json(e ? { published: true, feedback: e.student_feedback || '', publishedAt: e.student_feedback_published_at ?? null } : { published: false, feedback: null, publishedAt: null });
  }));
  return r;
}
