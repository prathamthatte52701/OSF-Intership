import { InputError } from './validation.js';

// Mongo null matching includes legacy documents without an assignment field.
export const applicationVisibility = admin => admin?.role === 'EVALUATOR'
  ? { $or: [{ assigned_evaluator_id: null }, { assigned_evaluator_id: admin.id }] }
  : {};

// Assignment writes the same application: concurrent reassignment conflicts and
// transaction retry rechecks visibility before any score/question/status commits.
export async function lockVisibleApplication(db, id, admin, opts) {
  const app = await db.collection('applications').findOneAndUpdate({ _id: id, ...applicationVisibility(admin) },
    { $inc: { operation_revision: 1 } }, { ...opts, returnDocument: 'after' });
  if (!app) throw new InputError('Submission not found.', 404);
  return app;
}
