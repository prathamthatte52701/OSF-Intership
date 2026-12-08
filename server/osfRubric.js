import express from 'express';
import { criteria } from './workflowRules.js';
import { InputError } from './validation.js';
import { requireRole } from './governance.js';
import { osfOnly } from './sessions.js';

export const DEFAULT_OSF_CRITERIA = Object.freeze(criteria(['Solution Quality', 'Relevance', 'Student Contribution']
  .map(name => ({ name, maximumMarks: 10, weightage: 100 / 3 }))).map(Object.freeze));

export function osfRubricView(stored) {
  return { criteria: stored?.criteria ?? structuredClone(DEFAULT_OSF_CRITERIA), revision: stored?.revision ?? 0,
    isDefault: !stored, updatedBy: stored?.updated_by ?? null, updatedAt: stored?.updated_at ?? null };
}
export async function resolveOsfRubric(db, challengeId, opts = {}) {
  const challenge = await db.collection('challenges').findOne({ _id: challengeId }, { ...opts, projection: { osf_rubric: 1 } });
  if (!challenge) throw new InputError('Challenge not found.', 404);
  return osfRubricView(challenge.osf_rubric);
}
export function createOsfRubricRouter({ conn, governance: g, adminAuth }) {
  const r = express.Router(), guard = [osfOnly, adminAuth, requireRole('SUPER_ADMIN')];
  r.get('/admin/challenges/:id/osf-rubric', guard, async (req, res, next) => {
    try { res.json({ rubric: await resolveOsfRubric(conn.db, req.params.id) }); } catch (error) { next(error); }
  });
  r.put('/admin/challenges/:id/osf-rubric', guard, async (req, res, next) => {
    try {
      const list = criteria(req.body?.criteria);
      const rubric = await g.transaction(async opts => {
        const old = await resolveOsfRubric(conn.db, req.params.id, opts);
        const stored = { criteria: list, revision: old.revision + 1, updated_by: req.admin.id, updated_at: new Date().toISOString() };
        await conn.db.collection('challenges').updateOne({ _id: req.params.id }, { $set: { osf_rubric: stored } }, opts);
        await g.audit({ role: 'admin', id: req.admin.id }, 'osf_rubric.configure', req.params.id,
          { previous_value: { criteria: old.criteria, revision: old.revision }, new_value: { criteria: list, revision: stored.revision } }, opts);
        return osfRubricView(stored);
      });
      res.json({ rubric });
    } catch (error) { next(error); }
  });
  return r;
}
