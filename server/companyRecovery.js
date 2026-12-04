import express from 'express';
import rateLimit from 'express-rate-limit';
import { newOtp,hashOtp,otpMatches,hashPassword,validatePassword } from './security.js';
import { InputError } from './validation.js';
import { sendCompanyPasswordResetEmail } from './mail.js';
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export function createCompanyRecoveryRouter({conn,governance:g}){
  const r=express.Router(),db=conn.db;const limiter=rateLimit({windowMs:3600000,limit:5,standardHeaders:'draft-8',legacyHeaders:false,handler:(_req,res)=>res.set('Retry-After','3600').status(429).json({error:'Too many password reset requests.'})});
  r.post('/auth/forgot-password',limiter,route(async(req,res)=>{
    const email=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase().slice(0,254):'';
    const c=await db.collection('companies').findOne({email},{collation:{locale:'en',strength:2}});const u=c&&await db.collection('users').findOne({company_id:c._id,password_setup_status:'COMPLETED'});
    if(u){const now=Date.now(),otp=newOtp();const hit=await db.collection('company_password_resets').findOneAndUpdate({_id:u._id,$or:[{last_sent_at:{$lte:now-60000}},{last_sent_at:{$exists:false}}]},{$set:{otp_hash:hashOtp(otp).toString('hex'),expires_at:now+300000,last_sent_at:now,attempts:0}},{returnDocument:'after'});
      if(hit)await sendCompanyPasswordResetEmail({to:c.email,otp}).catch(()=>{});
      else if(!await db.collection('company_password_resets').findOne({_id:u._id})){try{await db.collection('company_password_resets').insertOne({_id:u._id,otp_hash:hashOtp(otp).toString('hex'),expires_at:now+300000,last_sent_at:now,attempts:0});await sendCompanyPasswordResetEmail({to:c.email,otp}).catch(()=>{});}catch(e){if(e.code!==11000)throw e;}}
    }
    res.json({message:'If this account is eligible, a password reset code will be sent.'});
  }));
  r.post('/auth/reset-password',route(async(req,res)=>{
    const email=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():'';const {otp,newPassword}=req.body||{};
    if(typeof otp!=='string'||!/^\d{6}$/.test(otp)||!validatePassword(newPassword))throw new InputError('Enter a valid code and strong new password.');
    const c=await db.collection('companies').findOne({email},{collation:{locale:'en',strength:2}});const u=c&&await db.collection('users').findOne({company_id:c._id});const reset=u&&await db.collection('company_password_resets').findOne({_id:u._id,expires_at:{$gt:Date.now()},attempts:{$lt:5}});
    if(!reset)throw new InputError('Reset code is unavailable.',410);
    if(!otpMatches(otp,reset.otp_hash)){await db.collection('company_password_resets').updateOne({_id:u._id,attempts:{$lt:5}},{$inc:{attempts:1}});throw new InputError('Reset code is incorrect.');}
    const hash=await hashPassword(newPassword);
    await g.transaction(async opts=>{
      const hit=await db.collection('company_password_resets').deleteOne({_id:u._id,otp_hash:reset.otp_hash,expires_at:{$gt:Date.now()},attempts:{$lt:5}},opts);if(!hit.deletedCount)throw new InputError('Reset code already used or expired.',410);
      await db.collection('users').updateOne({_id:u._id},{$set:{password_hash:hash,password_changed_at:new Date().toISOString()}},opts);await db.collection('sessions').deleteMany({user_id:u._id},opts);
    });res.json({reset:true});
  }));return r;
}
