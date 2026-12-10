import express from 'express';
import { InputError } from './validation.js';
import { COMPANY_STAGE_STATUSES, changeApplicationStatus } from './applicationStatus.js';
import { osfOnly } from './sessions.js';
import { requireRole } from './governance.js';
import { applicationVisibility, lockVisibleApplication } from './adminVisibility.js';
import { osfEvaluationView } from './osfScores.js';
import { ranks } from './workflowRules.js';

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

// Item 5: computed rank over scored candidates, reusing the existing ranks() helper (adapted to
// its expected {application_id, weighted_total} shape — ties share a rank, same as company
// rankings do today). Unscored candidates get no computed rank.
function computedRanks(candidates) {
  const scored = candidates.filter(c => c.evaluation?.total != null);
  const byId = new Map(ranks(scored.map(c => ({ application_id: c.id, weighted_total: c.evaluation.total }))).map(r => [r.application_id, r.rank]));
  return candidates.map(c => ({ ...c, computedRank: byId.get(c.id) ?? null }));
}

// One Top 10 candidate row. Internal notes are left out unless the caller is authorized and asks.
export function candidateView(application, { name = null, evaluation, answered = false }, { includeInternalNotes = false } = {}) {
  const e = osfEvaluationView(evaluation, { includeInternalNotes });
  return { id: application._id, status: application.status, student: { id: application.student_id, fullName: name },
    evaluation: e ? { total: e.total, maximum: e.maximum, outcome: e.outcome, ...(includeInternalNotes ? { internalNotes: e.internalNotes } : {}) } : null,
    answeredQuestions: answered, rankOverride: application.rank_override ?? null };
}

// A challenge's Top 10 board in rank order. The Admin Panel and the support panel read the same ranking.
export async function shortlistCandidates(db, challengeId, filter = {}, { includeInternalNotes = false } = {}) {
  const C = name => db.collection(name);
  const apps = await C('applications').find({ ...filter, challenge_id: challengeId, status: { $in: [...DECIDABLE, 'NOT_SHORTLISTED', ...HELD] } }).toArray();
  const ids = apps.map(a => a._id);
  const evs = new Map((await C('osf_evaluations').find({ application_id: { $in: ids } }).toArray()).map(e => [e.application_id, e]));
  const names = new Map((await C('students').find({ _id: { $in: apps.map(a => a.student_id) } }, { projection: { full_name: 1 } }).toArray()).map(s => [s._id, s.full_name]));
  const answered = new Set(await C('cross_questions').distinct('application_id', { application_id: { $in: ids }, submitted_at: { $ne: null } }));
  // INTERPRETATION: "flags" is the document's own evaluator outcome signal (RECOMMEND_SHORTLIST /
  // DO_NOT_SHORTLIST / NEEDS_CLARIFICATION); "notes" is the existing internal notes, read-only here.
  // No new flags/tagging data model was created.
  let candidates = apps.map(a => candidateView(a, { name: names.get(a.student_id) ?? null, evaluation: evs.get(a._id), answered: answered.has(a._id) }, { includeInternalNotes }));
  candidates = computedRanks(candidates).map(cand => ({ ...cand, rank: cand.rankOverride?.rank ?? cand.computedRank ?? null }));
  return candidates.sort((x, y) => (x.rank ?? Infinity) - (y.rank ?? Infinity) || (y.evaluation?.total ?? -1) - (x.evaluation?.total ?? -1));
}

export function createShortlistRouter({ conn, governance: g, adminAuth }) {
  const r = express.Router(), C = name => conn.db.collection(name);
  r.get('/admin/challenges/:id/shortlist', osfOnly, adminAuth, route(async (req, res) => {
    const c = await C('challenges').findOne({ _id: req.params.id });
    if (!c) throw new InputError('Challenge not found.', 404);
    const candidates = await shortlistCandidates(conn.db, c._id, applicationVisibility(req.admin), { includeInternalNotes: true });
    const shortlistedCount = await C('applications').countDocuments({ challenge_id: c._id, status: { $in: HELD } });
    res.json({ challenge: { id: c._id, title: c.role_title, shortlistSize: c.shortlist_size ?? DEFAULT_SHORTLIST_SIZE }, shortlistedCount, candidates });
  }));
  // §3 Scoring: "evaluators can still override the rank with a written reason." General scoring
  // capability, not restricted to OSF_ADMIN+ — the actual Top 10 decision below stays gated.
  r.put('/admin/evaluations/:id/rank-override', osfOnly, adminAuth, route(async (req, res) => {
    const rank = req.body?.rank, reason = req.body?.reason;
    const fields = {};
    if (!Number.isInteger(rank) || rank < 1) fields.rank = 'Choose a whole number rank of 1 or higher.';
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 1000) fields.reason = 'Give a written reason of 1 to 1000 characters.';
    if (Object.keys(fields).length) throw new InputError('Fix the highlighted fields and save again.', 400, { fields });
    const override = await g.transaction(async opts => {
      const a = await lockVisibleApplication(conn.db, req.params.id, req.admin, opts);
      const value = { rank, reason: reason.trim(), by: req.admin.id, at: new Date().toISOString() };
      await C('applications').updateOne({ _id: a._id }, { $set: { rank_override: value } }, opts);
      await g.audit({ role: 'admin', id: req.admin.id }, 'shortlist.rank_override', a._id, { previous_value: a.rank_override ?? null, new_value: value }, opts);
      return value;
    });
    res.json({ rankOverride: override });
  }));
  r.post('/admin/challenges/:id/shortlist', osfOnly, adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => {
    if (!await C('challenges').findOne({ _id: req.params.id }, { projection: { _id: 1 } })) throw new InputError('Challenge not found.', 404);
    res.json(await decideShortlist({ db: conn.db, g }, req.params.id, req.body, { role: 'admin', id: req.admin.id }));
  }));
  return r;
}
