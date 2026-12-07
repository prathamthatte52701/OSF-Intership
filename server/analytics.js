import { activeChallengeFilter,isActiveChallenge,effectiveDeadline } from './workflowRules.js';
import express from 'express';
import { InputError } from './validation.js';
import { companyStudent } from './privacy.js';
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export function csvCell(value){const s=String(value??'');return `"${/^[\s]*[=+\-@\t\r]/.test(s)?"'":''}${s.replaceAll('"','""')}"`;}
export function dateFilter(query,field){const filter={};for(const [key,op]of [['from','$gte'],['to','$lte']])if(query[key]){if(!Number.isFinite(Date.parse(query[key])))throw new InputError('Invalid date filter.');const endOfDay=key==='to'&&/^\d{4}-\d{2}-\d{2}$/.test(query[key])?86400000-1:0;filter[op]=new Date(Date.parse(query[key])+endOfDay).toISOString();}if(filter.$gte&&filter.$lte&&filter.$gte>filter.$lte)throw new InputError('Invalid date range.');return Object.keys(filter).length?{[field]:filter}:{};}
// Presentation follows the existing workflow deadline; reads never expire or extend stored work.
export function taskTiming(application, challenge, now, { submitted = false, suspended = false } = {}) {
  const deadline = challenge ? effectiveDeadline(application, challenge) : null;
  const time = Date.parse(deadline);
  const available = Boolean(challenge) && challenge.status !== 'SUSPENDED' && !suspended;
  const started = Number.isFinite(Date.parse(application.started_at));
  return {
    deadline,
    ongoing: available && ['PUBLISHED', 'PAUSED', 'CLOSED'].includes(challenge.status) && started && application.status === 'IN_PROGRESS' && !submitted && time > now,
    evaluable: available && application.status === 'SUBMITTED' && submitted && time <= now,
  };
}
export function createAnalyticsRouter({conn,companyAuth,studentAuth,adminAuth}){
  const r=express.Router(),db=conn.db,C=n=>db.collection(n);
  const count=(name,filter)=>C(name).countDocuments(filter);
  async function trend(name,filter,date){return C(name).aggregate([{$match:filter},{$group:{_id:{$substrBytes:[`$${date}`,0,10]},count:{$sum:1}}},{$sort:{_id:1}}]).toArray();}
  async function recent(role,id){return C('notifications').find({role,account_id:id},{projection:{_id:0,event:1,message:1,created_at:1,destination:1}}).sort({created_at:-1}).limit(15).toArray();}
  async function companyScope(req){const filter={company_id:req.session.company_id};if(req.query.challengeId)filter._id=String(req.query.challengeId);const challenges=await C('challenges').find(filter).toArray();if(req.query.challengeId&&!challenges.length)throw new InputError('Challenge not found.',404);const applicationFilter={challenge_id:{$in:challenges.map(c=>c._id)},...dateFilter(req.query,'applied_at')};if(req.query.status)applicationFilter.status=String(req.query.status);return {challenges,applicationFilter};}
  r.get('/company/dashboard',companyAuth,route(async(req,res)=>{
    const now = Date.now();
    const {challenges,applicationFilter:f}=await companyScope(req);const applications=await C('applications').find(f).toArray();const ids=applications.map(a=>a._id);const evaluated=await C('evaluations').distinct('application_id',{application_id:{$in:ids},publication_status:'PUBLISHED'});const isAccepted=a=>Boolean(a.decided_at)&&!['PENDING','REJECTED','WITHDRAWN'].includes(a.status);const submitted=applications.filter(a=>a.status==='SUBMITTED');
    const challengeById = new Map(challenges.map(c => [c._id, c]));
    const submittedIds = new Set(await C('submissions').distinct('application_id', { application_id: { $in: ids }, submitted_at: { $ne: null } }));
    const timing = new Map(applications.map(a => [a._id, taskTiming(a, challengeById.get(a.challenge_id), now, { submitted: submittedIds.has(a._id) })]));
    res.json({activeChallenges:challenges.filter(c=>isActiveChallenge(c, now)).length,totalApplicants:applications.length,acceptedParticipants:applications.filter(isAccepted).length,pendingEvaluations:submitted.filter(a=>!evaluated.includes(a._id)&&timing.get(a._id).evaluable).length,shortlisted:applications.filter(a=>a.candidate_outcome==='SHORTLISTED').length,selected:applications.filter(a=>a.candidate_outcome==='SELECTED').length,upcomingDeadlines:applications.filter(a=>timing.get(a._id).ongoing).map(a=>({applicationId:a._id,challengeId:a.challenge_id,deadline:timing.get(a._id).deadline})).sort((a,b)=>a.deadline.localeCompare(b.deadline)).slice(0,20),funnel:{applied:applications.length,accepted:applications.filter(isAccepted).length,submitted:submitted.length,shortlisted:applications.filter(a=>a.shortlisted_at||a.candidate_outcome==='SHORTLISTED').length,selected:applications.filter(a=>a.selected_at||a.candidate_outcome==='SELECTED').length},participationTrend:await trend('applications',f,'applied_at'),recentActivity:await recent('company',req.session.company_id)});
  }));
  r.get('/student/dashboard',studentAuth,route(async(req,res)=>{
    const now = Date.now();
    const f={student_id:req.student.student_id,...dateFilter(req.query,'applied_at')};const applications=await C('applications').find(f).toArray(),ids=applications.map(a=>a._id);const evaluations=await C('evaluations').find({application_id:{$in:ids},publication_status:'PUBLISHED'},{projection:{_id:0,application_id:1,scores:1,weighted_total:1,feedback:1,evaluated_at:1}}).toArray();
    const challenges = await C('challenges').find({ _id: { $in: [...new Set(applications.map(a => a.challenge_id))] } }, { projection: { status: 1, overall_deadline: 1, company_id: 1 } }).toArray();
    const challengeById = new Map(challenges.map(c => [c._id, c]));
    const [companies, submittedIds] = await Promise.all([
      C('companies').find({ _id: { $in: [...new Set(challenges.map(c => c.company_id))] } }, { projection: { approval_status: 1, suspended_at: 1 } }).toArray(),
      C('submissions').distinct('application_id', { application_id: { $in: ids }, submitted_at: { $ne: null } }),
    ]);
    const companyById = new Map(companies.map(c => [c._id, c]));
    const submittedSet = new Set(submittedIds);
    const timing = new Map(applications.map(a => {
      const c = challengeById.get(a.challenge_id), company = companyById.get(c?.company_id);
      return [a._id, taskTiming(a, c, now, { submitted: submittedSet.has(a._id), suspended: !company || company.approval_status !== 'APPROVED' || Boolean(company.suspended_at) })];
    }));
    res.json({applied:applications.length,accepted:applications.filter(a=>a.status==='ACCEPTED').length,ongoing:applications.filter(a=>timing.get(a._id).ongoing).length,completed:applications.filter(a=>a.status==='SUBMITTED').length,evaluations,upcomingDeadlines:applications.filter(a=>timing.get(a._id).ongoing).map(a=>({applicationId:a._id,deadline:timing.get(a._id).deadline})),participationTrend:await trend('applications',f,'applied_at'),recentActivity:await recent('student',req.student.student_id)});
  }));
  r.get('/admin/dashboard',adminAuth,route(async(req,res)=>{
    const dates=dateFilter(req.query,'created_at');res.json({totalCompanies:await count('companies',{}),totalStudents:await count('student_users',{}),pendingCompanyApprovals:await count('companies',{$or:[{approval_status:{$in:['PENDING_APPROVAL','UNDER_REVIEW','MORE_INFORMATION_REQUIRED']}},{approval_status:{$exists:false}}]}),activeChallenges:await count('challenges',activeChallengeFilter()),suspendedCompanies:await count('companies',{approval_status:'SUSPENDED'}),suspendedStudents:await count('student_users',{account_status:'SUSPENDED'}),pendingPrivateDataRequests:await count('private_data_requests',{pending:true}),companyRegistrationTrend:await trend('companies',dates,'created_at'),studentParticipationTrend:await trend('applications',dateFilter(req.query,'applied_at'),'applied_at'),recentActivity:await recent('admin',req.admin.id)});
  }));
  r.get('/company/challenges/:id/results.csv',companyAuth,route(async(req,res)=>{
    const c=await C('challenges').findOne({_id:req.params.id,company_id:req.session.company_id});if(!c)throw new InputError('Challenge not found.',404);
    const filter={challenge_id:c._id};if(req.query.evaluated==='true'||req.query.evaluated==='false'){const ids=await C('evaluations').distinct('application_id',{challenge_id:c._id,publication_status:'PUBLISHED'});filter._id=req.query.evaluated==='true'?{$in:ids}:{$nin:ids};}
    const rows=[['Application ID','Student name','Skills','Status','Score','Outcome']];for(const a of await C('applications').find(filter).toArray()){
      const s=await C('students').findOne({_id:a.student_id},{projection:{full_name:1}});const skills=await C('student_skills').distinct('skill',{student_id:a.student_id});const e=await C('evaluations').findOne({application_id:a._id,publication_status:'PUBLISHED'});const p=companyStudent({id:a.student_id,fullName:s?.full_name,skills});rows.push([a._id,p.fullName,p.skills.join(', '),a.status,e?.weighted_total??'',a.candidate_outcome??'']);
    }res.set('Cache-Control','private, no-store').set('Content-Disposition','attachment; filename="challenge-results.csv"').type('text/csv').send(rows.map(row=>row.map(csvCell).join(',')).join('\r\n'));
  }));
  return r;
}
