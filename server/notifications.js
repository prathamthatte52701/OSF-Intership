import express from 'express';
import { InputError } from './validation.js';
import { field } from './registration.js';
import { newId } from './security.js';
import { effectiveDeadline } from './workflowRules.js';
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export function createNotificationRouter({conn,governance:g,workflow:w,companyAuth,studentAuth,adminAuth}){
  const r=express.Router(),db=conn.db;
  for(const [role,guard,owner] of [['company',companyAuth,req=>req.session.company_id],['student',studentAuth,req=>req.student.student_id],['admin',adminAuth,req=>req.admin.id]]){
    const filter=req=>({role,account_id:owner(req)});
    r.get(`/${role}/notifications`,guard,route(async(req,res)=>{
      let after={};
      if(req.query.cursor!==undefined){
        try{
          if(typeof req.query.cursor!=='string'||req.query.cursor.length>1024)throw new Error();
          const [timestamp,id]=JSON.parse(Buffer.from(req.query.cursor,'base64url').toString('utf8'));
          if(typeof timestamp!=='string'||!Number.isFinite(Date.parse(timestamp))||typeof id!=='string'||!id.length||id.length>128)throw new Error();
          after={$or:[{created_at:{$lt:timestamp}},{created_at:timestamp,_id:{$gt:id}}]};
        }catch{throw new InputError('Invalid notification cursor.');}
      }
      const rows=await db.collection('notifications').find({...filter(req),...after}).sort({created_at:-1,_id:1}).limit(21).toArray();
      const more=rows.length>20;if(more)rows.pop();const last=rows.at(-1);
      res.json({notifications:rows.map(n=>({id:n._id,event:n.event,message:n.message,destination:n.destination,readAt:n.read_at,createdAt:n.created_at})),nextCursor:more?Buffer.from(JSON.stringify([last.created_at,last._id])).toString('base64url'):null});
    }));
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
  const applications=await conn.db.collection('applications').find({status:'IN_PROGRESS',individual_deadline:{$gt:new Date(now).toISOString()}}).toArray();
  for(const a of applications){
    await g.transaction(async opts=>{
      const current=await conn.db.collection('applications').findOneAndUpdate({_id:a._id,status:'IN_PROGRESS'},{$inc:{reminder_revision:1}},{...opts,returnDocument:'after'});if(!current)return;
      const c=await conn.db.collection('challenges').findOneAndUpdate({_id:current.challenge_id,status:{$in:['PUBLISHED','PAUSED','CLOSED']}},{$inc:{operation_revision:1}},{...opts,returnDocument:'after'});if(!c)return;
      const company=await conn.db.collection('companies').findOneAndUpdate({_id:c.company_id,approval_status:'APPROVED'},{$inc:{operation_revision:1}},{...opts,returnDocument:'after'});if(!company)return;
      const deadline=effectiveDeadline(current,c),remaining=Date.parse(deadline)-now;if(!(remaining>0&&remaining<=86400000))return;
      const label=remaining<=3600000?'1H':'24H';
      await g.notify('student',current.student_id,`DEADLINE_${label}`,`${current._id}:${deadline}`,`Your task deadline is within ${label==='24H'?'24 hours':'1 hour'}.`,`/student/applications/${current._id}`,opts);
    });
  }
}
