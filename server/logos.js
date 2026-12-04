import express from 'express';
import rateLimit from 'express-rate-limit';
import { newSecret,sha256 } from './security.js';
import { InputError } from './validation.js';
export function validLogo(b,mime){
  if(!Buffer.isBuffer(b)||b.length>2*1024*1024)return false;
  if(mime==='image/png')return b.length>=45&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.subarray(12,16).toString()==='IHDR'&&b.readUInt32BE(16)>0&&b.readUInt32BE(20)>0&&b.readUInt32BE(16)<=4096&&b.readUInt32BE(20)<=4096&&b.subarray(-8,-4).toString()==='IEND';
  if(mime==='image/jpeg')return b.length>=24&&b[0]===255&&b[1]===216&&b[2]===255&&b[b.length-2]===255&&b[b.length-1]===217;
  if(mime==='image/webp')return b.length>=30&&b.subarray(0,4).toString()==='RIFF'&&b.readUInt32LE(4)+8===b.length&&b.subarray(8,12).toString()==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(b.subarray(12,16).toString());
  return false;
}
export function createLogoUploadRouter({db}){
  const r=express.Router(),limit=rateLimit({windowMs:3600000,limit:10,standardHeaders:'draft-8',legacyHeaders:false,handler:(_req,res)=>res.set('Retry-After','3600').status(429).json({error:'Too many logo uploads.'})});
  r.post('/registration-logo',limit,express.raw({type:['image/png','image/jpeg','image/webp'],limit:'2mb'}),async(req,res,next)=>{
    try{const mime=req.get('content-type')?.split(';')[0];if(!validLogo(req.body,mime))throw new InputError('Upload a valid PNG, JPEG or WebP logo of at most 2 MB.');const token=newSecret();await db.collection('registration_logos').insertOne({_id:sha256(token),bytes:req.body,mime,expires_at_date:new Date(Date.now()+1800000)});res.status(201).json({logoReference:token,expiresIn:1800});}catch(e){next(e);}
  });return r;
}
