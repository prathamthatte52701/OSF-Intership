import express from 'express';
import { newId } from './security.js';
import { InputError } from './validation.js';
import { allowedPrivateFields } from './privacy.js';
import { field } from './registration.js';
import { requireRole } from './governance.js';
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export const privateRequestView=d=>({id:d._id,companyId:d.company_id,companyName:d.company_name,studentId:d.student_id,fields:d.fields,reason:d.reason,status:d.status,createdAt:d.created_at,history:d.history,withdrawalNotice:'Withdrawal prevents future platform access. Information already obtained externally cannot automatically be recalled.'});
const view=privateRequestView;
export function createConsentRouter({conn,governance:g,workflow:w,companyAuth,studentAuth,adminAuth}) {
  const r=express.Router(),db=conn.db,C=n=>db.collection(n);
  async function assertSelectedHiring(d,opts){const challenges=await C('challenges').find({company_id:d.company_id,challenge_type:'HIRING'},opts).project({_id:1}).toArray();if(!await C('applications').findOne({student_id:d.student_id,candidate_outcome:'SELECTED',challenge_id:{$in:challenges.map(c=>c._id)}},opts))throw new InputError('An active hiring selection is required for private-data release.',409);}
  r.post('/company/private-data-requests',companyAuth,route(async(req,res)=>{
    let fields;try{fields=allowedPrivateFields(req.body?.fields);}catch{throw new InputError('Request only supported, distinct private fields.');}
    const studentId=field(req.body.studentId,'Student ID',1,80),reason=field(req.body.reason,'Reason',10,2000);
    const request=await g.transaction(async opts=>{
      const company=await w.company(req.session.company_id,opts);
      if(!await C('applications').findOne({student_id:studentId,candidate_outcome:'SELECTED',challenge_id:{$in:(await C('challenges').find({company_id:company._id,challenge_type:'HIRING'},opts).project({_id:1}).toArray()).map(c=>c._id)}},opts))throw new InputError('Select this student for hiring before requesting private information.',403);
      const ts=new Date().toISOString(),d={_id:newId(),company_id:company._id,company_name:company.company_name,student_id:studentId,fields,reason,status:'PENDING_ADMIN',pending:true,history:[{status:'PENDING_ADMIN',actor_role:'company',actor_id:req.session.account_id,at:ts}],created_at:ts};
      await C('private_data_requests').insertOne(d,opts);await g.admins('PRIVATE_DATA_REQUEST',d._id,'A selected student private-data request needs review.',opts);await g.audit({role:'company',id:req.session.account_id},'privacy.request',d._id,{},opts);return d;
    });res.status(201).json({request:view(request)});
  }));
  r.get('/company/private-data-requests',companyAuth,route(async(req,res)=>res.json({requests:(await C('private_data_requests').find({company_id:req.session.company_id}).sort({created_at:-1}).limit(100).toArray()).map(view)})));
  r.get('/admin/private-data-requests',adminAuth,requireRole('OSF_ADMIN', 'SUPER_ADMIN'),route(async(_req,res)=>res.json({requests:(await C('private_data_requests').find({}).sort({created_at:-1}).limit(100).toArray()).map(view)})));
  r.post('/admin/private-data-requests/:id/request-consent',adminAuth,requireRole('OSF_ADMIN', 'SUPER_ADMIN'),route(async(req,res)=>{
    const d=await transition(req.params.id,'PENDING_ADMIN','AWAITING_STUDENT',{role:'admin',id:req.admin.id},async(d,opts)=>{await g.notify('student',d.student_id,'CONSENT_REQUEST',d._id,'A company requests your consent to share specific private information.',`/student/privacy/requests/${d._id}`,opts);});res.json({request:view(d)});
  }));
  r.get('/student/private-data-requests',studentAuth,route(async(req,res)=>res.json({requests:(await C('private_data_requests').find({student_id:req.student.student_id}).sort({created_at:-1}).limit(100).toArray()).map(view)})));
  r.post('/student/private-data-requests/:id/consent',studentAuth,route(async(req,res)=>{
    if(typeof req.body?.accept!=='boolean')throw new InputError('Consent must be an explicit boolean.');
    const d=await transition(req.params.id,'AWAITING_STUDENT',req.body.accept?'CONSENTED':'DECLINED',{role:'student',id:req.student.student_id},async(d,opts)=>{
      await g.admins('STUDENT_CONSENT',d._id,'A student responded to a private-data consent request.',opts);await g.notify('company',d.company_id,req.body.accept?'CONSENT_RESPONSE':'CONSENT_DECLINED',d._id,req.body.accept?'Student consent received; admin approval is still required.':'Student declined consent. No private information was released.',`/dashboard/privacy/requests/${d._id}`,opts);
    });res.json({request:view(d)});
  }));
  r.post('/admin/private-data-requests/:id/approve',adminAuth,requireRole('OSF_ADMIN', 'SUPER_ADMIN'),route(async(req,res)=>{
    const d=await transition(req.params.id,'CONSENTED','APPROVED',{role:'admin',id:req.admin.id},async(d,opts)=>{
      await assertSelectedHiring(d,opts);
      // Release only the consented field list; no admin-provided additional scope.
      await C('private_data_grants').insertOne({_id:d._id,request_id:d._id,student_id:d.student_id,company_id:d.company_id,fields:d.fields,active:true,created_at:new Date().toISOString()},opts);
      await g.notify('company',d.company_id,'PRIVATE_DATA_APPROVED',d._id,'Consented private information is available.',`/dashboard/privacy/requests/${d._id}`,opts);await g.notify('student',d.student_id,'PRIVATE_DATA_RELEASED',d._id,'Your consented information has been released to the requesting company.',`/student/privacy/requests/${d._id}`,opts);
    });res.json({request:view(d)});
  }));
  r.post('/admin/private-data-requests/:id/deny',adminAuth,requireRole('OSF_ADMIN', 'SUPER_ADMIN'),route(async(req,res)=>{
    const reason=field(req.body?.reason,'Reason',2,2000);
    const d=await g.transaction(async opts=>{const d=await C('private_data_requests').findOne({_id:req.params.id,status:{$in:['PENDING_ADMIN','AWAITING_STUDENT','CONSENTED']}},opts);if(!d)throw new InputError('Request cannot be denied.',409);await C('private_data_requests').updateOne({_id:d._id},{$set:{status:'DENIED',pending:false},$push:{history:{status:'DENIED',actor_role:'admin',actor_id:req.admin.id,reason,at:new Date().toISOString()}}},opts);await g.audit({role:'admin',id:req.admin.id},'privacy.deny',d._id,{previous_value:{status:d.status,pending:d.pending??null},new_value:{status:'DENIED',pending:false}},opts);for(const [role,owner,prefix]of [['company',d.company_id,'/dashboard'],['student',d.student_id,'/student']])await g.notify(role,owner,'PRIVATE_DATA_DENIED',d._id,`OSF/admin denied the private-data request: ${reason} No private information was released.`,`${prefix}/privacy/requests/${d._id}`,opts);return {...d,status:'DENIED',history:[...d.history,{status:'DENIED',actor_role:'admin',reason,at:new Date().toISOString()}]};});res.json({request:view(d)});
  }));
  r.post('/student/private-data-requests/:id/withdraw',studentAuth,route(async(req,res)=>{
    const d=await g.transaction(async opts=>{
      const d=await C('private_data_requests').findOne({_id:req.params.id,student_id:req.student.student_id,status:{$in:['AWAITING_STUDENT','CONSENTED','APPROVED']}},opts);if(!d)throw new InputError('Consent cannot be withdrawn.',409);
      const grant=await C('private_data_grants').findOne({_id:d._id},{...opts,projection:{active:1}});
      await C('private_data_requests').updateOne({_id:d._id},{$set:{status:'WITHDRAWN',pending:false},$push:{history:{status:'WITHDRAWN',actor_role:'student',actor_id:req.student.student_id,at:new Date().toISOString()}}},opts);await C('private_data_grants').updateOne({_id:d._id},{$set:{active:false}},opts);await g.audit({role:'student',id:req.student.student_id},'privacy.withdraw',d._id,{previous_value:{status:d.status,pending:d.pending??null,grant_active:grant?.active??null},new_value:{status:'WITHDRAWN',pending:false,grant_active:grant?false:null}},opts);await g.notify('company',d.company_id,'CONSENT_WITHDRAWN',d._id,'Student consent was withdrawn; future access is revoked.',`/dashboard/privacy/requests/${d._id}`,opts);return {...d,status:'WITHDRAWN'};
    });res.json({request:view(d)});
  }));
  r.get('/company/private-data-requests/:id/data',companyAuth,route(async(req,res)=>{
    // A transaction serializes the grant check with withdrawal; private responses are never cached.
    const data=await g.transaction(async opts=>{
      await w.company(req.session.company_id,opts);
      const grant=await C('private_data_grants').findOneAndUpdate({_id:req.params.id,company_id:req.session.company_id,active:true},{$inc:{access_count:1}},{...opts,returnDocument:'after'});if(!grant)throw new InputError('No active private-data grant.',403);
      const request=await C('private_data_requests').findOne({_id:grant.request_id,status:'APPROVED'},opts);if(!request)throw new InputError('No active consent.',403);
      await assertSelectedHiring(request,opts);
      const student=await C('students').findOne({_id:grant.student_id},opts),user=student&&await C('student_users').findOne({_id:student.account_id},opts);if(!student||!user)throw new InputError('Student not found.',404);
      const mapping={email:user.email,phone:student.phone??null,college:student.college??null,degree:student.degree??null,graduationYear:student.graduation_year??null,location:student.location??null,resumeReference:student.resume_reference??null,linkedinUrl:student.linkedin_url??null};
      await g.audit({role:'company',id:req.session.account_id},'privacy.access',grant._id,{},opts);return Object.fromEntries(grant.fields.map(f=>[f,mapping[f]]));
    });res.set('Cache-Control','private, no-store').json({data});
  }));
  async function transition(id,from,to,actor,sideEffect){return g.transaction(async opts=>{
    const filter={_id:id,status:from,...(actor.role==='student'?{student_id:actor.id}:{})};const d=await C('private_data_requests').findOne(filter,opts);if(!d)throw new InputError('Request is unavailable for this transition.',409);
    const history={status:to,actor_role:actor.role,actor_id:actor.id,at:new Date().toISOString()};await C('private_data_requests').updateOne(filter,{$set:{status:to,pending:!['APPROVED','DECLINED','DENIED','WITHDRAWN'].includes(to)},$push:{history}},opts);await sideEffect(d,opts);await g.audit(actor,`privacy.${to.toLowerCase()}`,id,{previous_value:{status:d.status,pending:d.pending??null},new_value:{status:to,pending:!['APPROVED','DECLINED','DENIED','WITHDRAWN'].includes(to)}},opts);return {...d,status:to,history:[...d.history,history]};
  });}
  return r;
}
