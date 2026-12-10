import { newId } from '../../security.js';
import { InputError } from '../../validation.js';
import { SUPPORT_ROLE } from '../../roles.js';

const APPROVAL_TRANSITIONS = Object.freeze({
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
    if (!supportsTransactions) throw new InputError('This operation requires a MongoDB replica set. Configure a local replica set or use Atlas; see README.md: MongoDB replica-set requirement.', 503);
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
    const list = await db.collection('admin_users').find({ account_status: 'ACTIVE', role: { $ne: SUPPORT_ROLE } }, opts).project({ _id: 1 }).toArray();
    for (const a of list) await notify('admin', a._id, event, resource, message, destination || (event.includes('CONSENT') || event.includes('PRIVATE_DATA') ? `/admin/privacy/requests/${resource}` : `/admin/companies/${resource}`), opts);
  }
  async function audit(actor, action, resource, details = {}, opts = {}) {
    // Changes use previous_value/new_value; creation, read and export events may have only metadata.
    // Reserved identity/time fields always come from this append-only logger, never details.
    await db.collection('audit_logs').insertOne({ ...details, _id: newId(), actor_id: actor.id, actor_role: actor.role, action, resource_id: resource, created_at: new Date().toISOString() }, opts);
  }
  async function holdCompany(id,ts,opts){
    await db.collection('companies').updateOne({_id:id},{$set:{suspended_at:ts}},opts);
    const challenges=await db.collection('challenges').find({company_id:id},opts).toArray();
    for(const ch of challenges){
      if(['PUBLISHED','PAUSED'].includes(ch.status))await db.collection('challenges').updateOne({_id:ch._id},{$set:{status:'SUSPENDED',suspended_from:ch.status,suspended_at:ts}},opts);
      for(const app of await db.collection('applications').find({challenge_id:ch._id,status:{$in:['PENDING','ACCEPTED','IN_PROGRESS','SUBMITTED']}},opts).toArray())await notify('student',app.student_id,'COMPANY_SUSPENDED',`${ch._id}:${ts}`,'Company activity is on hold for review. Your saved work and remaining task time are preserved.',`/student/applications/${app._id}`,opts);
    }
  }
  async function changeApproval(id, to, actor, reason = '', { reapply = false } = {}) {
    return transaction(async opts => {
      const companies = db.collection('companies'); const c = await companies.findOne({ _id: id }, opts);
      if (!c) throw new InputError('Company not found.', 404);
      const from = c.approval_status || 'PENDING_APPROVAL'; assertTransition(from, to);
      if (['REJECTED', 'MORE_INFORMATION_REQUIRED', 'SUSPENDED'].includes(to) && !reason) throw new InputError('A reason is required.');
      if (to === 'APPROVED' && (!c.verified_at || !await db.collection('users').findOne({ company_id: id, password_setup_status: 'COMPLETED' }, opts))) throw new InputError('Email verification and password setup must be completed.', 409);
      if (from === 'REJECTED' && (actor.role !== 'company' || !reapply || (c.reapplication_count || 0) >= 3 || !Number.isFinite(Date.parse(c.approval_changed_at)) || Date.now() - Date.parse(c.approval_changed_at) < 86400000)) throw new InputError('Reapply after 24 hours; maximum three reapplications.', 409);
      const ts = new Date().toISOString();
      const update = { $set: { approval_status: to, approval_reason: reason, approval_changed_at: ts } };
      if(to==='SUSPENDED')update.$set.suspended_at=ts;
      if (from === 'REJECTED') update.$inc = { reapplication_count: 1 };
      await companies.updateOne({ _id: id }, update, opts);
      await db.collection('approval_history').insertOne({ _id: newId(), company_id: id, actor_id: actor.id, actor_role: actor.role, previous_status: from, new_status: to, reason, created_at: ts }, opts);
      await audit(actor, 'company.approval', id, { previous_status: from, new_status: to, previous_value: { approval_status: from, approval_reason: c.approval_reason ?? null }, new_value: { approval_status: to, approval_reason: reason } }, opts);
      await notify('company', id, 'APPROVAL', ts, `Company status: ${to}${reason ? ` — ${reason}` : ''}`, '/dashboard/approval', opts);
      if(to==='SUSPENDED')await holdCompany(id,ts,opts);
      if(to==='APPROVED'&&c.suspended_at){
        const duration=Date.now()-Date.parse(c.suspended_at),shift=d=>new Date(Date.parse(d)+duration).toISOString();
        for(const ch of await db.collection('challenges').find({company_id:id,status:{$in:['CLOSED','ARCHIVED']}},opts).toArray()){
          if(ch.overall_deadline)await db.collection('challenges').updateOne({_id:ch._id},{$set:{overall_deadline:shift(ch.overall_deadline)}},opts);
          for(const app of await db.collection('applications').find({challenge_id:ch._id,status:{$in:['ACCEPTED','IN_PROGRESS','SUBMITTED']}},opts).toArray()){
            if(app.individual_deadline&&Date.parse(app.individual_deadline)>Date.parse(c.suspended_at))await db.collection('applications').updateOne({_id:app._id},{$set:{individual_deadline:shift(app.individual_deadline)}},opts);
            await notify('student',app.student_id,'COMPANY_REINSTATED',`${ch._id}:${ts}`,'Company activity resumed. Remaining task time was compensated; the challenge remains closed to new applications.',`/student/applications/${app._id}`,opts);
          }
        }
        await companies.updateOne({_id:id},{$unset:{suspended_at:''}},opts);
      }
      if (to === 'PENDING_APPROVAL') await admins('COMPANY_RESUBMITTED', `${id}:${ts}`, 'A company application needs review.', opts,`/admin/companies/${id}`);
      return { approvalStatus: to, reason };
    });
  }
  return { transaction, notify, admins, audit, changeApproval,holdCompany };
}
