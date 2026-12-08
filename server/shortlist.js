import express from 'express';
import { InputError } from './validation.js';
import { COMPANY_STAGE_STATUSES, changeApplicationStatus } from './applicationStatus.js';
import { osfOnly } from './sessions.js';
import { requireRole } from './governance.js';
import { applicationVisibility } from './adminVisibility.js';
import { osfScoreSummary } from './osfScores.js';

// FRD section 8. Selection is always an explicit OSF decision: nothing in the code shortlists on its own
// (not a submission, an assessment mark or a score). The limit is the challenge's shortlist_size (default 10).
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const DEFAULT_SHORTLIST_SIZE = 10;
const HELD = ['SHORTLISTED', ...COMPANY_STAGE_STATUSES];
const DECIDABLE = ['UNDER_REVIEW', 'CROSS_QUESTIONING'];

export async function assertShortlistRoom(db, challengeId, adding, opts = {}, sizeOverride) {
  if (adding === 0 && sizeOverride === undefined) return;
  const c = await db.collection('challenges').findOne({ _id: challengeId }, opts);
  if (!c) throw new InputError('Challenge not found.', 404);
  // All entry paths (batch, single status and lowering the setting) write this same document.
  // A snapshot race therefore conflicts and withTransaction retries against the committed count.
  const locked = await db.collection('challenges').findOneAndUpdate({ _id: challengeId, shortlist_revision: c.shortlist_revision ?? null },
    { $set: { shortlist_revision: (c.shortlist_revision ?? 0) + 1 } }, { ...opts, returnDocument: 'after' });
  if (!locked) throw new InputError('This shortlist changed while you were working. Reload and try again.', 409);
  const size = sizeOverride ?? locked.shortlist_size ?? DEFAULT_SHORTLIST_SIZE;
  const held = await db.collection('applications').countDocuments({ challenge_id: challengeId, status: { $in: HELD } }, opts);
  if (held + adding > size) throw new InputError(`The shortlist for this challenge is limited to ${size}; ${held} already selected, so at most ${Math.max(0, size - held)} more can be added.`, 409);
}

function decisionInput(body) {
  const list = key => body?.[key] == null ? [] : body[key];
  const shortlisted = list('shortlisted'), notShortlisted = list('notShortlisted');
  if (![shortlisted, notShortlisted].every(l => Array.isArray(l) && l.every(id => typeof id === 'string' && id.length <= 64))) throw new InputError('Send lists of application IDs.', 400);
  const all = [...shortlisted, ...notShortlisted];
  if (!all.length) throw new InputError('Choose at least one student.', 400);
  if (new Set(all).size !== all.length) throw new InputError('Each student can appear once in a decision.', 400);
  return { shortlisted, notShortlisted };
}

// Whole decision or nothing: every status change, notification and the audit row share one transaction.
export async function decideShortlist({ db, g }, challengeId, body, actor) {
  const input = decisionInput(body);
  return g.transaction(async opts => {
    const apps = await db.collection('applications').find({ _id: { $in: [...input.shortlisted, ...input.notShortlisted] } }, opts).toArray();
    const byId = new Map(apps.map(a => [a._id, a]));
    for (const id of [...input.shortlisted, ...input.notShortlisted]) {
      const a = byId.get(id);
      if (!a || a.challenge_id !== challengeId) throw new InputError('Every student must belong to this challenge.', 409);
    }
    // Replaying the same decision is harmless: students already at the target status are left alone.
    const plan = [...input.shortlisted.map(id => [id, 'SHORTLISTED']), ...input.notShortlisted.map(id => [id, 'NOT_SHORTLISTED'])].filter(([id, to]) => byId.get(id).status !== to);
    if (!plan.length) return { changed: 0 };
    for (const [id] of plan) if (!DECIDABLE.includes(byId.get(id).status)) throw new InputError('Only submissions under OSF review can be shortlisted or declined.', 409);
    await assertShortlistRoom(db, challengeId, plan.filter(([, to]) => to === 'SHORTLISTED').length, opts);
    for (const [id, to] of plan) await changeApplicationStatus({ db, g }, id, to, actor, opts);
    const counts = statuses => statuses.reduce((out, status) => ({ ...out, [status]: (out[status] || 0) + 1 }), {});
    await g.audit(actor, 'shortlist.decide', challengeId, { shortlisted: input.shortlisted, not_shortlisted: input.notShortlisted, changed: plan.length,
      scope: 'affected_applications', previous_value: { status_counts: counts(plan.map(([id]) => byId.get(id).status)) },
      new_value: { status_counts: counts(plan.map(([, to]) => to)) } }, opts);
    return { changed: plan.length };
  });
}

export function createShortlistRouter({ conn, governance: g, adminAuth }) {
  const r = express.Router(), C = name => conn.db.collection(name);
  r.get('/admin/challenges/:id/shortlist', osfOnly, adminAuth, route(async (req, res) => {
    const c = await C('challenges').findOne({ _id: req.params.id });
    if (!c) throw new InputError('Challenge not found.', 404);
    const apps = await C('applications').find({ ...applicationVisibility(req.admin), challenge_id: c._id, status: { $in: [...DECIDABLE, 'NOT_SHORTLISTED', ...HELD] } }).toArray();
    const ids = apps.map(a => a._id);
    const evs = new Map((await C('osf_evaluations').find({ application_id: { $in: ids } }).toArray()).map(e => [e.application_id, e]));
    const names = new Map((await C('students').find({ _id: { $in: apps.map(a => a.student_id) } }, { projection: { full_name: 1 } }).toArray()).map(s => [s._id, s.full_name]));
    const answered = new Set(await C('cross_questions').distinct('application_id', { application_id: { $in: ids }, submitted_at: { $ne: null } }));
    const candidates = apps.map(a => ({ id: a._id, status: a.status, student: { id: a.student_id, fullName: names.get(a.student_id) ?? null },
      evaluation: osfScoreSummary(evs.get(a._id)), answeredQuestions: answered.has(a._id) }))
      .sort((x, y) => (y.evaluation?.total ?? -1) - (x.evaluation?.total ?? -1));
    const shortlistedCount = await C('applications').countDocuments({ challenge_id: c._id, status: { $in: HELD } });
    res.json({ challenge: { id: c._id, title: c.role_title, shortlistSize: c.shortlist_size ?? DEFAULT_SHORTLIST_SIZE }, shortlistedCount, candidates });
  }));
  r.post('/admin/challenges/:id/shortlist', osfOnly, adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => {
    if (!await C('challenges').findOne({ _id: req.params.id }, { projection: { _id: 1 } })) throw new InputError('Challenge not found.', 404);
    res.json(await decideShortlist({ db: conn.db, g }, req.params.id, req.body, { role: 'admin', id: req.admin.id }));
  }));
  return r;
}
