import express from 'express';
import { InputError } from './validation.js';
import { osfOnly } from './sessions.js';
import { csvCell, dateFilter } from './analytics.js';
import { effectiveDeadline, isActiveChallenge, isExpiredChallenge } from './workflowRules.js';
import { ADMIN_SET_STATUSES, changeApplicationStatus } from './applicationStatus.js';
import { assertShortlistRoom } from './shortlist.js';
import { ADMIN_ROLES, requireRole } from './governance.js';
import { applicationVisibility, lockVisibleApplication } from './adminVisibility.js';

const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const EXPORT_LIMIT = 5000;
const escaped = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function filters(query) {
  const result = {};
  for (const key of ['companyId', 'company', 'challengeId', 'challenge', 'status', 'outcome', 'from', 'to', 'search']) {
    if (query[key] === undefined) continue;
    if (typeof query[key] !== 'string' || query[key].length > 150) throw new InputError('Invalid filter.');
    if (query[key].trim()) result[key] = query[key].trim();
  }
  for (const [key, alias] of [['companyId', 'company'], ['challengeId', 'challenge']]) {
    if (result[key] && result[alias] && result[key] !== result[alias]) throw new InputError('Conflicting filters.');
    result[key] ||= result[alias]; delete result[alias];
    if (!result[key]) delete result[key];
  }
  dateFilter(result, 'created_at');
  return result;
}
function pagination(query, defaultLimit = 50) {
  const read = (key, fallback, max) => {
    if (query[key] === undefined) return fallback;
    if (typeof query[key] !== 'string' || !/^[1-9]\d*$/.test(query[key]) || Number(query[key]) > max) throw new InputError(`Invalid ${key}.`, 400, { fields: { [key]: `Use a whole number from 1 to ${max}.` } });
    return Number(query[key]);
  };
  const page = read('page', 1, 1000000), limit = read('limit', defaultLimit, 100);
  return { page, limit, offset: (page - 1) * limit };
}
const join = (from, localField, fields, as) => ({ $lookup: { from, localField, foreignField: '_id', pipeline: [{ $project: fields }], as } });

export function createAdminControlsRouter({ conn, governance: g, adminAuth }) {
  const r = express.Router(), C = name => conn.db.collection(name);
  r.use('/admin', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  async function applications(f, offset, limit, id, admin) {
    const match = { ...applicationVisibility(admin), ...dateFilter(f, 'applied_at'), ...(id ? { _id: id } : {}), ...(f.challengeId ? { challenge_id: f.challengeId } : {}), ...(f.status ? { status: f.status } : {}), ...(f.outcome ? { candidate_outcome: f.outcome } : {}) };
    const pipeline = [
      { $match: match },
      join('challenges', 'challenge_id', { _id: 1, company_id: 1, role_title: 1, status: 1, overall_deadline: 1 }, 'ch'),
      { $unwind: { path: '$ch', preserveNullAndEmptyArrays: true } },
      ...(f.companyId ? [{ $match: { 'ch.company_id': f.companyId } }] : []),
      join('students', 'student_id', { _id: 1, full_name: 1 }, 'student'),
      { $unwind: { path: '$student', preserveNullAndEmptyArrays: true } },
      ...(f.search ? [{ $match: { 'student.full_name': { $regex: escaped(f.search), $options: 'i' } } }] : []),
      { $sort: { applied_at: -1, _id: 1 } },
      { $facet: { count: [{ $count: 'total' }], rows: [
        { $skip: offset }, { $limit: limit },
        join('companies', 'ch.company_id', { _id: 1, company_name: 1 }, 'company'),
        { $lookup: { from: 'submissions', localField: '_id', foreignField: 'application_id', pipeline: [{ $match: { submitted_at: { $ne: null } } }, { $project: { _id: 0, submitted_at: 1 } }], as: 'submission' } },
        { $lookup: { from: 'evaluations', localField: '_id', foreignField: 'application_id', pipeline: [{ $match: { publication_status: 'PUBLISHED' } }, { $project: { _id: 0, 'scores.criterionId': 1, 'scores.marks': 1, weighted_total: 1, feedback: 1, evaluated_at: 1 } }], as: 'evaluation' } },
        { $project: { _id: 1, challenge_id: 1, student_id: 1, status: 1, applied_at: 1, accepted_at: 1, started_at: 1, individual_deadline: 1, submitted_at: 1, decided_at: 1, shortlisted_at: 1, selected_at: 1, candidate_outcome: 1, ch: 1, student: 1, company: 1, evaluation: 1, submission: 1 } },
      ] } },
    ];
    const [result] = await C('applications').aggregate(pipeline).toArray();
    return { total: result?.count[0]?.total || 0, rows: (result?.rows || []).map(a => {
      const e = a.evaluation[0], company = a.company[0];
      return { id: a._id, challenge: { id: a.challenge_id, title: a.ch?.role_title || '', status: a.ch?.status || null }, company: { id: a.ch?.company_id || null, name: company?.company_name || '' }, student: { id: a.student_id, fullName: a.student?.full_name || '' }, status: a.status,
        appliedAt: a.applied_at || null, acceptedAt: a.accepted_at || null, startedAt: a.started_at || null, individualDeadline: effectiveDeadline(a, a.ch), submittedAt: a.submission[0]?.submitted_at || a.submitted_at || null, decidedAt: a.decided_at || null, shortlistedAt: a.shortlisted_at || null, selectedAt: a.selected_at || null, outcome: a.candidate_outcome || null,
        evaluation: e ? { scores: (e.scores || []).map(s => ({ criterionId: s.criterionId, marks: s.marks })), weightedTotal: e.weighted_total, feedback: e.feedback || '', evaluatedAt: e.evaluated_at || null } : null };
    }) };
  }
  async function challenges(f, offset, limit) {
    const match = { ...dateFilter(f, 'created_at'), ...(f.companyId ? { company_id: f.companyId } : {}), ...(f.challengeId ? { _id: f.challengeId } : {}), ...(f.search ? { role_title: { $regex: escaped(f.search), $options: 'i' } } : {}) };
    if (f.status === 'ACTIVE') { match.status = 'PUBLISHED'; match.overall_deadline = { $gt: new Date().toISOString() }; }
    else if (f.status === 'EXPIRED') match.overall_deadline = { $lte: new Date().toISOString() };
    else if (f.status) match.status = f.status;
    const [total, docs] = await Promise.all([C('challenges').countDocuments(match), C('challenges').find(match).sort({ created_at: -1, _id: 1 }).skip(offset).limit(limit).toArray()]);
    const ids = docs.map(c => c._id);
    const [companies, counts] = await Promise.all([
      C('companies').find({ _id: { $in: [...new Set(docs.map(c => c.company_id))] } }, { projection: { company_name: 1 } }).toArray(),
      C('applications').aggregate([{ $match: { challenge_id: { $in: ids } } }, { $group: { _id: '$challenge_id', count: { $sum: 1 } } }]).toArray(),
    ]);
    const names = new Map(companies.map(c => [c._id, c.company_name])), applicants = new Map(counts.map(c => [c._id, c.count]));
    return { total, rows: docs.map(c => ({ ...c, companyName: names.get(c.company_id) || '', applicantCount: applicants.get(c._id) || 0, isActive: isActiveChallenge(c), isExpired: isExpiredChallenge(c), ...(c.closed_by ? { closedBy: c.closed_by, closedReason: c.closed_reason, closedAt: c.closed_at } : {}) })) };
  }
  r.post('/admin/challenges/:id/close', adminAuth, requireRole('SUPER_ADMIN'), route(async (req, res) => {
    const reason = req.body?.reason;
    if (typeof reason !== 'string' || reason.trim().length < 2 || reason.trim().length > 2000) throw new InputError('Reason must contain 2–2000 characters.', 400, { fields: { reason: 'Enter a reason of 2–2000 characters.' } });
    const closed = await g.transaction(async opts => {
      const c = await C('challenges').findOneAndUpdate({ _id: req.params.id }, { $inc: { operation_revision: 1 } }, { ...opts, returnDocument: 'after' });
      if (!c) throw new InputError('Challenge not found.', 404);
      if (!['PUBLISHED', 'PAUSED'].includes(c.status)) throw new InputError(`Cannot close a challenge in ${c.status} status.`, 409);
      const company = await C('companies').updateOne({ _id: c.company_id }, { $inc: { operation_revision: 1 } }, opts);
      if (!company.matchedCount) throw new InputError('Company not found.', 404);
      const ts = new Date().toISOString(), fields = { status: 'CLOSED', closed_by: 'ADMIN', closed_reason: reason.trim(), closed_at: ts, closed_by_admin_id: req.admin.id, updated_at: ts };
      await C('challenges').updateOne({ _id: c._id }, { $set: fields, $inc: { status_revision: 1 } }, opts);
      await g.audit({ role: 'admin', id: req.admin.id }, 'challenge.admin_close', c._id, { reason: fields.closed_reason,
        previous_value: Object.fromEntries(Object.keys(fields).map(key => [key, c[key] ?? null])), new_value: fields }, opts);
      const message = `Challenge closed by OSF administration: ${fields.closed_reason}`;
      await g.notify('company', c.company_id, 'CHALLENGE_ADMIN_CLOSED', c._id, message, '/dashboard/challenges', opts);
      for (const a of await C('applications').find({ challenge_id: c._id }, { ...opts, projection: { student_id: 1 } }).toArray()) await g.notify('student', a.student_id, 'CHALLENGE_ADMIN_CLOSED', c._id, message, `/student/applications/${a._id}`, opts);
      return { id: c._id, status: 'CLOSED', closedBy: 'ADMIN', closedReason: fields.closed_reason, closedAt: ts, statusRevision: (c.status_revision || 0) + 1 };
    });
    res.json({ challenge: closed });
  }));
  r.get('/admin/challenges', adminAuth, route(async (req, res) => { const p = pagination(req.query, 100), result = await challenges(filters(req.query), p.offset, p.limit); res.json({ challenges: result.rows, total: result.total, page: p.page, limit: p.limit }); }));
  r.get('/admin/applications', adminAuth, route(async (req, res) => { const p = pagination(req.query), result = await applications(filters(req.query), p.offset, p.limit, undefined, req.admin); res.json({ applications: result.rows, total: result.total, page: p.page, limit: p.limit }); }));
  r.get('/admin/applications/:id', adminAuth, route(async (req, res) => {
    const result = await applications({}, 0, 1, req.params.id, req.admin), a = result.rows[0];
    if (!a) throw new InputError('Application not found.', 404);
    const s = await C('submissions').findOne({ application_id: a.id, submitted_at: { $ne: null } }, { projection: { _id: 1, submitted_at: 1, updated_at: 1, file_reference: 1 } });
    const file = s?.file_reference && await C('submission_files').findOne({ _id: s.file_reference, application_id: a.id }, { projection: { _id: 1, mime_type: 1, size_bytes: 1, created_at: 1 } });
    res.json({ application: { ...a, submission: s ? { id: s._id, submittedAt: s.submitted_at, updatedAt: s.updated_at || null, file: file ? { id: file._id, mimeType: file.mime_type, sizeBytes: file.size_bytes, uploadedAt: file.created_at } : null } : null } });
  }));
  // Decision D2: OSF (admin) sets every status after SUBMITTED, through the one guarded helper.
  r.post('/admin/applications/:id/status', osfOnly, adminAuth, (req, res, next) => requireRole(...(['UNDER_REVIEW', 'CROSS_QUESTIONING'].includes(req.body?.status) ? ADMIN_ROLES : ['OSF_ADMIN', 'SUPER_ADMIN']))(req, res, next), route(async (req, res) => {
    const to = req.body?.status;
    if (!ADMIN_SET_STATUSES.includes(to)) throw new InputError('Choose a status OSF sets.', 400, { fields: { status: 'Choose a status OSF sets.' } });
    const a = await g.transaction(async opts => {
      const app = await lockVisibleApplication(conn.db, req.params.id, req.admin, opts);
      if (to === 'SHORTLISTED' && app.status !== 'SHORTLISTED') await assertShortlistRoom(conn.db, app.challenge_id, 1, opts);
      return changeApplicationStatus({ db: conn.db, g }, req.params.id, to, { role: 'admin', id: req.admin.id }, opts);
    });
    res.json({ application: { id: a._id, status: a.status, statusRevision: a.status_revision, statusChangedAt: a.status_changed_at } });
  }));
  for (const kind of ['applications', 'challenges']) r.get(`/admin/export/${kind}.csv`, adminAuth, requireRole('SUPER_ADMIN'), route(async (req, res) => {
    const f = filters(req.query); pagination(req.query);
    const result = await (kind === 'applications' ? applications : challenges)(f, 0, EXPORT_LIMIT + 1), truncated = result.total > EXPORT_LIMIT || result.rows.length > EXPORT_LIMIT;
    const rows = kind === 'applications' ? [['Challenge', 'Company', 'Student name', 'Status', 'Applied date', 'Submitted date', 'Weighted total', 'Outcome']] : [['Title', 'Company', 'Status', 'Application window', 'Overall deadline', 'Applicant count', 'Closed by']];
    for (const a of result.rows.slice(0, EXPORT_LIMIT)) rows.push(kind === 'applications' ? [a.challenge.title, a.company.name, a.student.fullName, a.status, a.appliedAt, a.submittedAt, a.evaluation?.weightedTotal, a.outcome] : [a.role_title, a.companyName, a.status, `${a.application_opens_at || ''} — ${a.application_closes_at || ''}`, a.overall_deadline, a.applicantCount, a.closedBy]);
    await g.audit({ role: 'admin', id: req.admin.id }, 'export.admin', kind, { kind, filters: f, truncated, row_count: rows.length - 1 });
    res.set('Cache-Control', 'private, no-store').set('X-Export-Truncated', String(truncated)).set('X-Export-Row-Limit', String(EXPORT_LIMIT)).set('Content-Disposition', `attachment; filename="admin-${kind}${truncated ? '-truncated' : ''}.csv"`).type('text/csv').send(rows.map(row => row.map(csvCell).join(',')).join('\r\n'));
  }));
  return r;
}
