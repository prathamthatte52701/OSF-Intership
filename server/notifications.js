import express from 'express';
import { InputError } from './validation.js';
import { field } from './registration.js';
import { newId } from './security.js';
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export function createNotificationRouter({conn,governance:g,workflow:w,companyAuth,studentAuth,adminAuth}){
  const r=express.Router(),db=conn.db;
  for(const [role,guard,owner] of [['company',companyAuth,req=>req.session.company_id],['student',studentAuth,req=>req.student.student_id],['admin',adminAuth,req=>req.admin.id]]){
    const filter=req=>({role,account_id:owner(req)});
    r.get(`/${role}/notifications`,guard,route(async(req,res)=>{const rows=await db.collection('notifications').find(filter(req)).sort({created_at:-1,_id:1}).limit(100).toArray();res.json({notifications:rows.map(n=>({id:n._id,event:n.event,message:n.message,destination:n.destination,readAt:n.read_at,createdAt:n.created_at}))});}));
    r.get(`/${role}/notifications/unread-count`,guard,route(async(req,res)=>res.json({count:await db.collection('notifications').countDocuments({...filter(req),read_at:null})})));
    r.post(`/${role}/notifications/read-all`,guard,route(async(req,res)=>{await db.collection('notifications').updateMany({...filter(req),read_at:null},{$set:{read_at:new Date().toISOString()}});res.json({read:true});}));
    r.post(`/${role}/notifications/:id/read`,guard,route(async(req,res)=>{const hit=await db.collection('notifications').updateOne({...filter(req),_id:req.params.id},{$set:{read_at:new Date().toISOString()}});if(!hit.matchedCount)throw new InputError('Notification not found.',404);res.json({read:true});}));
  }
  r.post('/company/challenges/:id/announcements',companyAuth,route(async(req,res)=>{
    const message=field(req.body?.message,'Announcement',2,2000);
    const id=await g.transaction(async opts=>{const c=await w.owned(req.params.id,req.session.company_id,opts);if(c.status==='SUSPENDED')throw new InputError('Challenge is suspended.',409);const id=newId();await db.collection('announcements').insertOne({_id:id,challenge_id:c._id,company_id:c.company_id,message,created_at:new Date().toISOString()},opts);for(const a of await db.collection('applications').find({challenge_id:c._id,status:{$nin:['REJECTED','WITHDRAWN']}},opts).toArray())await g.notify('student',a.student_id,'ANNOUNCEMENT',id,message,`/student/applications/${a._id}`,opts);return id;});res.status(201).json({id});
  }));
  return r;
}
export async function sweepReminders(conn,g,now=Date.now()){
  const applications=await conn.db.collection('applications').find({status:{$in:['IN_PROGRESS','SUBMITTED']},individual_deadline:{$gt:new Date(now).toISOString(),$lte:new Date(now+86400000).toISOString()}}).toArray();
  for(const a of applications){
    const c=await conn.db.collection('challenges').findOne({_id:a.challenge_id});if(!c||c.status==='SUSPENDED'||!await conn.db.collection('companies').findOne({_id:c.company_id,approval_status:'APPROVED'}))continue;
    const remaining=Date.parse(a.individual_deadline)-now;
    for(const [label,threshold] of [['24H',86400000],['1H',3600000]])if(remaining<=threshold)await g.notify('student',a.student_id,`DEADLINE_${label}`,`${a._id}:${a.individual_deadline}`,`Your task deadline is within ${label==='24H'?'24 hours':'1 hour'}.`,`/student/applications/${a._id}`);
  }
}
