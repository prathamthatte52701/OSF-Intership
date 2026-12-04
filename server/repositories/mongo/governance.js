import { newId } from '../../security.js';
import { InputError } from '../../validation.js';

export const APPROVAL_TRANSITIONS = Object.freeze({
  PENDING_APPROVAL: ['UNDER_REVIEW'], UNDER_REVIEW: ['MORE_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED'],
  MORE_INFORMATION_REQUIRED: ['PENDING_APPROVAL'], REJECTED: ['PENDING_APPROVAL'],
  APPROVED: ['SUSPENDED', 'PENDING_APPROVAL'], SUSPENDED: ['APPROVED'],
});
export function assertTransition(from, to) {
  if (!APPROVAL_TRANSITIONS[from]?.includes(to)) throw new InputError('Invalid approval transition.', 409);
}
export function createGovernanceRepo(conn) {
  const { db, client, supportsTransactions } = conn;
  async function transaction(fn) {
    if (!supportsTransactions) throw new InputError('This operation requires a MongoDB replica set.', 503);
    const session = client.startSession();
    try { let result; await session.withTransaction(async () => { result = await fn({ session }); }, { maxCommitTimeMS: 15000 }); return result; }
    finally { await session.endSession(); }
  }
  async function notify(role, accountId, event, resourceId, message, destination, opts = {}) {
    // Unique event/resource/recipient key makes retries and reminder scans restart-safe.
    const id = `${role}:${accountId}:${event}:${resourceId}`;
    await db.collection('notifications').updateOne({ _id: id }, { $setOnInsert: { role, account_id: accountId, event, resource_id: resourceId, message, destination, read_at: null, created_at: new Date().toISOString() } }, { upsert: true, ...opts });
  }
  async function admins(event, resource, message, opts, destination) {
    const list = await db.collection('admin_users').find({ account_status: 'ACTIVE' }, opts).project({ _id: 1 }).toArray();
    for (const a of list) await notify('admin', a._id, event, resource, message, destination || (event.includes('CONSENT') || event.includes('PRIVATE_DATA') ? `/admin/privacy/requests/${resource}` : `/admin/companies/${resource}`), opts);
  }
  async function audit(actor, action, resource, details = {}, opts = {}) {
    await db.collection('audit_logs').insertOne({ _id: newId(), actor_id: actor.id, actor_role: actor.role, action, resource_id: resource, ...details, created_at: new Date().toISOString() }, opts);
  }
  async function changeApproval(id, to, actor, reason = '', { reapply = false } = {}) {
    return transaction(async opts => {
      const companies = db.collection('companies'); const c = await companies.findOne({ _id: id }, opts);
      if (!c) throw new InputError('Company not found.', 404);
      const from = c.approval_status || 'PENDING_APPROVAL'; assertTransition(from, to);
      if (['REJECTED', 'MORE_INFORMATION_REQUIRED', 'SUSPENDED'].includes(to) && !reason) throw new InputError('A reason is required.');
      if (to === 'APPROVED' && (!c.verified_at || !await db.collection('users').findOne({ company_id: id, password_setup_status: 'COMPLETED' }, opts))) throw new InputError('Email verification and password setup must be completed.', 409);
      if (from === 'REJECTED' && (actor.role !== 'company' || !reapply || (c.reapplication_count || 0) >= 3 || Date.now() - Date.parse(c.approval_changed_at) < 86400000)) throw new InputError('Reapply after 24 hours; maximum three reapplications.', 409);
      const ts = new Date().toISOString();
      const update = { $set: { approval_status: to, approval_reason: reason, approval_changed_at: ts } };
      if (from === 'REJECTED') update.$inc = { reapplication_count: 1 };
      await companies.updateOne({ _id: id }, update, opts);
      await db.collection('approval_history').insertOne({ _id: newId(), company_id: id, actor_id: actor.id, actor_role: actor.role, previous_status: from, new_status: to, reason, created_at: ts }, opts);
      await audit(actor, 'company.approval', id, { previous_status: from, new_status: to }, opts);
      await notify('company', id, 'APPROVAL', ts, `Company status: ${to}${reason ? ` — ${reason}` : ''}`, '/dashboard/approval', opts);
      if (to === 'SUSPENDED') {
        const active = await db.collection('challenges').find({ company_id: id, status: { $in: ['PUBLISHED', 'PAUSED'] } }, opts).toArray();
        for (const ch of active) {
          await db.collection('challenges').updateOne({ _id: ch._id }, { $set: { status: 'SUSPENDED', suspended_from: ch.status, suspended_at: ts } }, opts);
          const apps = await db.collection('applications').find({ challenge_id: ch._id }, opts).toArray();
          for (const app of apps) await notify('student', app.student_id, 'COMPANY_SUSPENDED', `${ch._id}:${ts}`, 'Company suspended. Your saved work is preserved; activity is on hold.', `/student/applications/${app._id}`, opts);
        }
      }
      if (to === 'PENDING_APPROVAL') await admins('COMPANY_RESUBMITTED', id, 'A company application needs review.', opts);
      return { approvalStatus: to, reason };
    });
  }
  return { transaction, notify, admins, audit, changeApproval };
}
