import { isActiveChallenge,isExpiredChallenge } from './workflowRules.js';
import express from 'express';
import { field } from './registration.js';
import { InputError } from './validation.js';
import { challengeEligibility, eligibilityView } from './eligibility.js';
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export function challengeResponse(c) {
  return {id:c._id,companyId:c.company_id,roleTitle:c.role_title,taskDescription:c.task_description,requiredSkills:c.required_skills,status:c.status,isActive:isActiveChallenge(c),isExpired:isExpiredChallenge(c),
    challengeType:c.challenge_type,domain:c.domain,objective:c.objective??null,allowsTeam:Boolean(c.allows_team),shortlistSize:c.shortlist_size??10,expectedDeliverables:c.expected_deliverables,difficulty:c.difficulty,opportunityType:c.opportunity_type,
    allowedSubmissionFormats:c.allowed_submission_formats,isPaid:Boolean(c.is_paid),compensationDetails:c.compensation_details,candidateCount:c.candidate_count,
    acceptedCount:c.accepted_count||0,applicationOpensAt:c.application_opens_at,applicationClosesAt:c.application_closes_at,overallDeadline:c.overall_deadline,
    individualTaskDurationDays:c.individual_task_duration_days,evaluationCriteria:c.evaluation_criteria,reference:c.reference,language:c.language,extraInformation:c.extra_information,
    createdAt:c.created_at,updatedAt:c.updated_at,...c.closed_by?{closedBy:c.closed_by,closedReason:c.closed_reason,closedAt:c.closed_at}:{}};
}
const appResponse=a=>({id:a._id,challengeId:a.challenge_id,status:a.status,appliedAt:a.applied_at,startedAt:a.started_at,individualDeadline:a.individual_deadline,...a.deadlineShortened!==undefined?{deadlineShortened:a.deadlineShortened,...a.deadlineShortened?{normalDurationDays:a.normalDurationDays,grantedHours:a.grantedHours}:{}}:{}});
export function createWorkflowRouter({workflow:w,companyAuth,studentAuth,db}) {
  const r=express.Router();
  r.get('/company/challenges/:id',companyAuth,route(async(req,res)=>res.json({challenge:challengeResponse(await w.read(req.params.id,req.session.company_id))})));
  r.get('/company/applications/:id/evaluation',companyAuth,route(async(req,res)=>res.json({evaluation:await w.review(req.params.id,req.session.company_id)})));
  r.post('/company/challenges',companyAuth,route(async(req,res)=>res.status(201).json({challenge:challengeResponse(await w.create(req.body,req.session.company_id))})));
  r.put('/company/challenges/:id',companyAuth,route(async(req,res)=>res.json({challenge:challengeResponse(await w.edit(req.params.id,req.body,req.session.company_id))})));
  for(const [action,to] of Object.entries({publish:'PUBLISHED',pause:'PAUSED',resume:'PUBLISHED',close:'CLOSED',archive:'ARCHIVED'}))r.post(`/company/challenges/:id/${action}`,companyAuth,route(async(req,res)=>res.json({challenge:challengeResponse(await w.transition(req.params.id,to,req.session.company_id))})));
  r.post('/company/challenges/:id/extend-deadline',companyAuth,route(async(req,res)=>res.json({challenge:challengeResponse(await w.edit(req.params.id,{applicationClosesAt:req.body.applicationClosesAt,overallDeadline:req.body.overallDeadline},req.session.company_id))})));
  r.get('/student/challenges/:id/eligibility',studentAuth,route(async(req,res)=>res.json(eligibilityView(await challengeEligibility(db,req.params.id,req.student.student_id)))));
  r.post('/student/challenges/:id/accept',studentAuth,route(async(req,res)=>res.status(201).json({application:appResponse(await w.accept(req.params.id,req.student.student_id))})));
  r.post('/student/applications/:id/start',studentAuth,route(async(req,res)=>res.json({application:appResponse(await w.start(req.params.id,req.student.student_id,req.body?.acceptShortenedWindow))})));
  r.post('/student/applications/:id/withdraw',studentAuth,route(async(req,res)=>res.json(await w.withdraw(req.params.id,req.student.student_id))));
  // Decision D2: OSF scores and records outcomes; the company's evaluation view is read-only.
  for(const path of ['/company/applications/:id/evaluation','/company/applications/:id/evaluation/publish'])r[path.endsWith('publish')?'post':'put'](path,companyAuth,route(async()=>{throw new InputError('OSF evaluates submissions and records outcomes. The company view is read-only.',403);}));
  // Decision D2: OSF records every candidate outcome; the company can no longer set one.
  r.post('/company/applications/:id/decision',companyAuth,route(async()=>{throw new InputError('OSF records candidate outcomes. Companies can view them but cannot change them.',403);}));
  r.get('/company/challenges/:id/rankings',companyAuth,route(async(req,res)=>res.json({rankings:await w.ranking(req.params.id,req.session.company_id)})));
  return r;
}
