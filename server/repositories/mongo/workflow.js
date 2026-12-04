import { newId } from '../../security.js';
import { InputError } from '../../validation.js';
import { CHALLENGE_TRANSITIONS, challengeInput, startDeadline, weightedScore, ranks } from '../../workflowRules.js';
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
  async function participantNotifications(ch,event,message,opts) { for(const a of await co('applications').find({challenge_id:ch._id},opts).toArray())await g.notify('student',a.student_id,event,`${ch._id}:${ch.operation_revision||0}`,message,`/student/applications/${a._id}`,opts); }
  return { company, owned, touchChallenge,
    async read(id,companyId){const c=await co('challenges').findOne({_id:id,company_id:companyId});if(!c)throw new InputError('Challenge not found.',404);return c;},
    async review(id,companyId){const a=await co('applications').findOne({_id:id});if(!a||!await co('challenges').findOne({_id:a.challenge_id,company_id:companyId}))throw new InputError('Application not found.',404);return co('evaluations').findOne({application_id:id},{projection:{_id:0,company_id:0}});},
    async create(body, companyId) {return g.transaction(async opts=>{await company(companyId,opts);const ts=new Date().toISOString();const c={_id:newId(),company_id:companyId,...challengeInput(body),status:'DRAFT',created_at:ts,updated_at:ts,accepted_count:0};await co('challenges').insertOne(c,opts);return c;});},
    async edit(id,body,companyId) {return g.transaction(async opts=>{const c=await owned(id,companyId,opts); if(!['DRAFT','PUBLISHED','PAUSED'].includes(c.status))throw new InputError('Challenge is not editable.',409);
      const input=challengeInput(body,c);
      if(c.status!=='DRAFT') {
        const material=['challenge_type','required_skills','task_description','expected_deliverables','evaluation_criteria','individual_task_duration_days','candidate_count','allowed_submission_formats','difficulty','opportunity_type','is_paid','compensation_details','application_opens_at'];
        if(await co('applications').countDocuments({challenge_id:id},opts) && material.some(k=>JSON.stringify(input[k])!==JSON.stringify(c[k])))throw new InputError('Material requirements are locked after applications exist.',409);
        if(Date.parse(input.application_closes_at)<Date.parse(c.application_closes_at)||Date.parse(input.overall_deadline)<Date.parse(c.overall_deadline))throw new InputError('Published deadlines may only be extended.',409);
      }
      await co('challenges').updateOne({_id:id},{$set:{...input,updated_at:new Date().toISOString()}},opts);await participantNotifications(c,'CHALLENGE_UPDATED','Challenge information changed. Existing task deadlines are unchanged.',opts);return {...c,...input};});},
    async transition(id,to,companyId) {return g.transaction(async opts=>{const c=await owned(id,companyId,opts);if(!CHALLENGE_TRANSITIONS[c.status]?.includes(to))throw new InputError('Invalid challenge transition.',409);
      if(to==='PUBLISHED' && (Date.parse(c.application_closes_at)<=Date.now() || Date.parse(c.overall_deadline)<=Date.now()))throw new InputError('Challenge deadlines have passed.',409);
      if(to==='PUBLISHED')challengeInput({},c);
      await co('challenges').updateOne({_id:id},{$set:{status:to,updated_at:new Date().toISOString()}},opts); await participantNotifications(c,'CHALLENGE_STATUS',`Challenge status: ${to}`,opts);return {...c,status:to};});},
    async apply(challengeId,studentId) {return g.transaction(async opts=>{if(!studentId)throw new InputError('Complete your profile first.',409);const c=await touchChallenge(challengeId,opts);const now=Date.now();if(c.status!=='PUBLISHED'||now<Date.parse(c.application_opens_at)||now>Date.parse(c.application_closes_at))throw new InputError('Challenge is unavailable for applications.',409);
      const ts=new Date(now).toISOString(), a={_id:newId(),challenge_id:challengeId,student_id:studentId,status:'PENDING',applied_at:ts,created_at:ts,updated_at:ts,individual_deadline:null,started_at:null};await participantAccount(studentId,opts);await co('applications').insertOne(a,opts);await g.notify('company',c.company_id,'NEW_APPLICATION',a._id,'A student applied to your challenge.',`/dashboard/applications/${a._id}`,opts);return a;});},
    async decide(id,companyId,accept,reason) {return g.transaction(async opts=>{const a=await co('applications').findOne({_id:id},opts);if(!a)throw new InputError('Application not found.',404);const c=await owned(a.challenge_id,companyId,opts);if(!['PUBLISHED','PAUSED'].includes(c.status)||a.status!=='PENDING')throw new InputError('Application cannot be decided.',409);
      if(accept && Date.parse(c.overall_deadline)<Date.now()+c.individual_task_duration_days*86400000)throw new InputError('Insufficient time remains for participation.',409);
      if(accept){const hit=await co('challenges').updateOne({_id:c._id,$expr:{$lt:[{$ifNull:['$accepted_count',0]},'$candidate_count']}},{$inc:{accepted_count:1}},opts);if(!hit.matchedCount)throw new InputError('Participant capacity reached.',409);}
      const status=accept?'ACCEPTED':'REJECTED',decidedAt=new Date().toISOString();await co('applications').updateOne({_id:id},{$set:{status,rejection_reason:reason||null,decided_at:decidedAt,...accept?{accepted_at:decidedAt}:{}}},opts);await g.notify('student',a.student_id,`APPLICATION_${status}`,id,`Your application was ${status.toLowerCase()}.`, `/student/applications/${id}`,opts);return {...a,status};});},
    async withdraw(id,studentId) {return g.transaction(async opts=>{const a=await participant(id,studentId,opts);const c=await touchChallenge(a.challenge_id,opts);if(!['PENDING','ACCEPTED'].includes(a.status))throw new InputError('Withdraw only before starting.',409);
      if(a.status==='ACCEPTED')await co('challenges').updateOne({_id:c._id,accepted_count:{$gt:0}},{$inc:{accepted_count:-1}},opts);await co('applications').updateOne({_id:id},{$set:{status:'WITHDRAWN',updated_at:new Date().toISOString()}},opts);await g.notify('company',c.company_id,'APPLICATION_WITHDRAWN',id,'A student withdrew an application.',`/dashboard/applications/${id}`,opts);return {status:'WITHDRAWN'};});},
    async start(id,studentId) {return g.transaction(async opts=>{const a=await participant(id,studentId,opts);const c=await touchChallenge(a.challenge_id,opts);if(a.status!=='ACCEPTED')throw new InputError('Company acceptance is required before starting.',409);if(c.status==='ARCHIVED')throw new InputError('Challenge is archived.',409);
      const now=Date.now(),deadline=startDeadline(now,c.individual_task_duration_days,c.overall_deadline),startedAt=new Date(now).toISOString();await co('applications').updateOne({_id:id},{$set:{status:'IN_PROGRESS',started_at:startedAt,individual_deadline:deadline}},opts);return {...a,status:'IN_PROGRESS',started_at:startedAt,individual_deadline:deadline};});},
    async evaluate(id,companyId,body,publish) {return g.transaction(async opts=>{const a=await co('applications').findOne({_id:id},opts);if(!a)throw new InputError('Application not found.',404);const c=await owned(a.challenge_id,companyId,opts);if(c.status==='SUSPENDED'||a.status!=='SUBMITTED'||Date.now()<Date.parse(a.individual_deadline))throw new InputError('Evaluate submitted work only after the individual deadline.',409);
      if(!await co('submissions').findOne({application_id:id,submitted_at:{$ne:null}},opts))throw new InputError('No submitted work.',409);
      const old=await co('evaluations').findOne({application_id:id},opts);if(old?.publication_status==='PUBLISHED')throw new InputError('Published evaluations are immutable.',409);
      const scores=body.scores??[];const total=weightedScore(c.evaluation_criteria,scores,publish);
      const feedback=typeof body.feedback==='string'?body.feedback.trim():'';const notes=typeof body.internalNotes==='string'?body.internalNotes.trim():'';if(feedback.length>5000||notes.length>5000)throw new InputError('Feedback/notes maximum 5000 characters.');
      const e={scores:scores.map(s=>({criterionId:s.criterionId,marks:s.marks})),weighted_total:total,feedback,internal_notes:notes,publication_status:publish?'PUBLISHED':'DRAFT',evaluated_at:new Date().toISOString(),challenge_id:c._id,company_id:companyId};
      await co('evaluations').updateOne({application_id:id},{$set:e,$setOnInsert:{_id:newId()}},{upsert:true,...opts});if(publish)await g.notify('student',a.student_id,'EVALUATION_PUBLISHED',id,'Your evaluation is available.',`/student/applications/${id}`,opts);return e;});},
    async candidateDecision(id,companyId,outcome,notes) {return g.transaction(async opts=>{const a=await co('applications').findOne({_id:id},opts);if(!a)throw new InputError('Application not found.',404);const c=await owned(a.challenge_id,companyId,opts);if(a.status!=='SUBMITTED')throw new InputError('Only submitted applicants can be selected.',409);if(!['SHORTLISTED','SELECTED','NOT_SELECTED'].includes(outcome))throw new InputError('Invalid outcome.');if(outcome==='SELECTED'&&c.challenge_type!=='HIRING')throw new InputError('Hiring selection requires a hiring challenge.',409);
      await co('applications').updateOne({_id:id},{$set:{candidate_outcome:outcome,candidate_notes:notes,...outcome==='SHORTLISTED'?{shortlisted_at:a.shortlisted_at||new Date().toISOString()}:{},...outcome==='SELECTED'?{selected_at:a.selected_at||new Date().toISOString()}:{}}},opts);if(a.candidate_outcome!==outcome)await g.notify('student',a.student_id,'CANDIDATE_OUTCOME',`${id}:${outcome}:${new Date().toISOString()}`,`Company decision: ${outcome.toLowerCase().replaceAll('_',' ')}`,`/student/applications/${id}`,opts);return {outcome};});},
    async ranking(id,companyId){const c=await co('challenges').findOne({_id:id,company_id:companyId});if(!c)throw new InputError('Challenge not found.',404);return ranks(await co('evaluations').find({challenge_id:id,publication_status:'PUBLISHED'}).project({application_id:1,weighted_total:1}).toArray());},
  };
  async function participantAccount(studentId,opts){const p=await co('students').findOne({_id:studentId},opts);if(!p||!await co('student_users').findOne({_id:p.account_id,account_status:'ACTIVE'},opts))throw new InputError('Active student profile required.',403);}
}
