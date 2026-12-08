import { newId } from '../../security.js';
import { InputError } from '../../validation.js';
import { challengeEligibility, ELIGIBILITY_REASONS } from '../../eligibility.js';
import { changeApplicationStatus } from '../../applicationStatus.js';
import { assertShortlistRoom, DEFAULT_SHORTLIST_SIZE } from '../../shortlist.js';
import { CHALLENGE_TRANSITIONS, challengeInput, startDeadline, effectiveDeadline, ranks } from '../../workflowRules.js';
export function createWorkflowRepo(conn, g) {
  const { db } = conn; const co = n=>db.collection(n);
  async function company(id, opts) {
    const c = await co('companies').findOneAndUpdate({ _id:id, approval_status:'APPROVED' }, { $inc:{ operation_revision:1 } }, { ...opts, returnDocument:'after' });
    if (!c) throw new InputError('Approved company required.',403); return c;
  }
  async function owned(id, companyId, opts) { await company(companyId,opts); const c=await co('challenges').findOne({_id:id,company_id:companyId},opts); if(!c)throw new InputError('Challenge not found.',404); return c; }
  async function touchChallenge(id, opts) {
    const c=await co('challenges').findOneAndUpdate({_id:id},{$inc:{operation_revision:1}},{...opts,returnDocument:'after'});
    if(!c)throw new InputError('Challenge not found.',404); await company(c.company_id,opts); if(c.status==='SUSPENDED')throw new InputError('Challenge activity is suspended.',409);return c;
  }
  async function participant(appId, studentId, opts) {
    const userProfile=await co('students').findOne({_id:studentId},opts);
    if(!userProfile || !await co('student_users').findOne({_id:userProfile.account_id,account_status:'ACTIVE'},opts))throw new InputError('Active student profile required.',403);
    const a=await co('applications').findOne({_id:appId,student_id:studentId},opts); if(!a)throw new InputError('Application not found.',404);return a;
  }
  async function participantNotifications(ch,event,message,opts) { for(const a of await co('applications').find({challenge_id:ch._id},opts).toArray())await g.notify('student',a.student_id,event,event==='CHALLENGE_STATUS'?`${ch._id}:status:${ch.status_revision}`:`${ch._id}:${ch.operation_revision||0}`,message,`/student/applications/${a._id}`,opts); }
  return { company, owned, touchChallenge,
    async read(id,companyId){const c=await co('challenges').findOne({_id:id,company_id:companyId});if(!c)throw new InputError('Challenge not found.',404);return c;},
    async review(id,companyId){const a=await co('applications').findOne({_id:id});if(!a||!await co('challenges').findOne({_id:a.challenge_id,company_id:companyId}))throw new InputError('Application not found.',404);return co('evaluations').findOne({application_id:id},{projection:{_id:0,company_id:0}});},
    async create(body, companyId) {return g.transaction(async opts=>{await company(companyId,opts);const ts=new Date().toISOString();const c={_id:newId(),company_id:companyId,...challengeInput(body),status:'DRAFT',created_at:ts,updated_at:ts,accepted_count:0};await co('challenges').insertOne(c,opts);return c;});},
    async edit(id,body,companyId) {return g.transaction(async opts=>{const c=await owned(id,companyId,opts); if(!['DRAFT','PUBLISHED','PAUSED'].includes(c.status))throw new InputError('Challenge is not editable.',409);
      const input=challengeInput(body,c);
      if(input.shortlist_size<(c.shortlist_size??DEFAULT_SHORTLIST_SIZE))await assertShortlistRoom(db,id,0,opts,input.shortlist_size);
      if(c.status!=='DRAFT') {
        const material=['challenge_type','required_skills','task_description','expected_deliverables','evaluation_criteria','individual_task_duration_days','candidate_count','allowed_submission_formats','difficulty','opportunity_type','is_paid','compensation_details','application_opens_at'];
        if(await co('applications').countDocuments({challenge_id:id},opts) && material.some(k=>JSON.stringify(input[k])!==JSON.stringify(c[k])))throw new InputError('Material requirements are locked after applications exist.',409);
        if(Date.parse(input.application_closes_at)<Date.parse(c.application_closes_at)||Date.parse(input.overall_deadline)<Date.parse(c.overall_deadline))throw new InputError('Published deadlines may only be extended.',409);
      }
      // Each committed edit gets its own revision, so the notification identity differs per edit while a retried
      // transaction (rolled back, same revision) still upserts exactly one notification.
      const updated=await co('challenges').findOneAndUpdate({_id:id},{$set:{...input,updated_at:new Date().toISOString()},$inc:{operation_revision:1}},{...opts,returnDocument:'after'});
      await participantNotifications(updated,'CHALLENGE_UPDATED','Challenge information changed. Existing task deadlines are unchanged.',opts);return updated;});},
    async transition(id,to,companyId) {
      // Freeze the requested revision outside the retried transaction: a concurrent pause/close must
      // not silently become a different, newly valid transition when withTransaction retries.
      const expected=await co('challenges').findOne({_id:id,company_id:companyId},{projection:{status:1,status_revision:1}});
      if(!expected)throw new InputError('Challenge not found.',404);
      return g.transaction(async opts=>{const c=await owned(id,companyId,opts);
      if(c.status!==expected.status || (c.status_revision??0)!==(expected.status_revision??0))throw new InputError('This challenge changed while you were working. Reload and try again.',409);
      if(!CHALLENGE_TRANSITIONS[c.status]?.includes(to))throw new InputError('Invalid challenge transition.',409);
      if(to==='PUBLISHED' && (Date.parse(c.application_closes_at)<=Date.now() || Date.parse(c.overall_deadline)<=Date.now()))throw new InputError('Challenge deadlines have passed.',409);
      if(to==='PUBLISHED')challengeInput({},c);
      const changed=await co('challenges').findOneAndUpdate({_id:id,status:expected.status,status_revision:expected.status_revision??null},{$set:{status:to,status_revision:(expected.status_revision??0)+1,updated_at:new Date().toISOString()}},{...opts,returnDocument:'after'});
      if(!changed)throw new InputError('This challenge changed while you were working. Reload and try again.',409);
      await participantNotifications(changed,'CHALLENGE_STATUS',`Challenge status: ${to}`,opts);return changed;});},
    // Decision D1: the student self-accepts; eligibility is the one shared rule, enforced inside the transaction.
    async accept(challengeId,studentId) {return g.transaction(async opts=>{const e=await challengeEligibility(db,challengeId,studentId,opts);
      if(!e.eligible)throw new InputError(e.reason,['ACCOUNT_INACTIVE','PROFILE_INCOMPLETE'].includes(e.code)?403:409,{code:e.code,...e.applicationId?{details:{applicationId:e.applicationId}}:{}});
      const c=e.challenge,ts=new Date().toISOString(),actor={role:'student',id:studentId};
      const seat=await co('challenges').updateOne({_id:c._id,status:'PUBLISHED',$expr:{$lt:[{$ifNull:['$accepted_count',0]},'$candidate_count']}},{$inc:{accepted_count:1,operation_revision:1}},opts);if(!seat.matchedCount)throw new InputError(ELIGIBILITY_REASONS.CAPACITY_REACHED,409,{code:'CAPACITY_REACHED'});
      let a;if(e.existing)a=await changeApplicationStatus({db,g},e.existing._id,'ACCEPTED',actor,opts,{accepted_at:ts,decided_at:ts});
      else{a={_id:newId(),challenge_id:challengeId,student_id:studentId,status:'ACCEPTED',applied_at:ts,accepted_at:ts,decided_at:ts,created_at:ts,updated_at:ts,individual_deadline:null,started_at:null,status_revision:0,assigned_evaluator_id:null};
        try{await co('applications').insertOne(a,opts);}catch(err){if(err?.code===11000)throw new InputError(ELIGIBILITY_REASONS.ALREADY_ACCEPTED,409,{code:'ALREADY_ACCEPTED'});throw err;}
        await g.notify('student',studentId,'APPLICATION_STATUS',`${a._id}:status:0`,'You accepted the challenge. Your workspace is ready.',`/student/applications/${a._id}`,opts);}
      await g.audit(actor,'application.accept',a._id,{challenge_id:challengeId,...e.existing?{previous_value:{status:e.existing.status},new_value:{status:'ACCEPTED'}}:{}},opts);await g.notify('company',c.company_id,'NEW_APPLICATION',a._id,'A student accepted your challenge.',`/dashboard/applications/${a._id}`,opts);return a;});},
    async withdraw(id,studentId) {return g.transaction(async opts=>{const a=await participant(id,studentId,opts);const c=await touchChallenge(a.challenge_id,opts);if(!['PENDING','ACCEPTED'].includes(a.status))throw new InputError('Withdraw only before starting.',409);
      await changeApplicationStatus({db,g},id,'WITHDRAWN',{role:'student',id:studentId},opts);await g.notify('company',c.company_id,'APPLICATION_WITHDRAWN',id,'A student withdrew an application.',`/dashboard/applications/${id}`,opts);return {status:'WITHDRAWN'};});},
    async start(id,studentId,acceptShortenedWindow=false) {return g.transaction(async opts=>{const a=await participant(id,studentId,opts);const c=await touchChallenge(a.challenge_id,opts);if(a.status!=='ACCEPTED')throw new InputError('Accept the challenge before starting.',409);if(!['PUBLISHED','PAUSED'].includes(c.status))throw new InputError('This challenge is not open for task starts.',409);
      const now=Date.now(),deadline=startDeadline(now,c.individual_task_duration_days,c.overall_deadline),startedAt=new Date(now).toISOString();
      const grantedMs=Date.parse(deadline)-now,deadlineShortened=grantedMs<c.individual_task_duration_days*86400000;
      if(grantedMs<3600000)throw new InputError('The final deadline is too close to start this task; at least one hour is required.',409,{code:'START_WINDOW_TOO_SHORT',next:'Contact the company or choose another challenge.'});
      const window={normalDurationDays:c.individual_task_duration_days,grantedHours:grantedMs/3600000};
      if(deadlineShortened && acceptShortenedWindow!==true)throw new InputError('Confirm the shortened task window before starting.',409,{code:'LATE_START_CONFIRMATION_REQUIRED',next:'Review the remaining time and explicitly accept the shortened window.',details:{...window,grantedDeadline:deadline,overallDeadline:c.overall_deadline}});
      const moved=await changeApplicationStatus({db,g},id,'IN_PROGRESS',{role:'student',id:studentId},opts,{started_at:startedAt,individual_deadline:deadline});return {...moved,started_at:startedAt,individual_deadline:deadline,deadlineShortened,...deadlineShortened?window:{}};});},
    async ranking(id,companyId){const c=await co('challenges').findOne({_id:id,company_id:companyId});if(!c)throw new InputError('Challenge not found.',404);return ranks(await co('evaluations').find({challenge_id:id,publication_status:'PUBLISHED'}).project({application_id:1,weighted_total:1}).toArray());},
  };
  async function participantAccount(studentId,opts){const p=await co('students').findOne({_id:studentId},opts);if(!p||!await co('student_users').findOne({_id:p.account_id,account_status:'ACTIVE'},opts))throw new InputError('Active student profile required.',403);}
}
