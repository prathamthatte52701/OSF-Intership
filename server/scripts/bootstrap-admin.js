import '../env.js';
import { pathToFileURL } from 'node:url';
import { createRepositories } from '../repositories/index.js';
import { hashPassword, newId, validatePassword } from '../security.js';
import { ADMIN_ROLES } from '../governance.js';
export async function bootstrapAdmin(conn, {email,password,reset=false,role='SUPER_ADMIN'}) {
  if(!ADMIN_ROLES.includes(role))throw new Error('Invalid admin role.');
  email=email?.trim().toLowerCase();
  if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!validatePassword(password))throw new Error('Supply a valid admin email and strong password through the process environment.');
  if(!conn.supportsTransactions)throw new Error('Admin bootstrap requires a replica set.');
  const session=conn.client.startSession();
  try{await session.withTransaction(async()=>{
    const db=conn.db,opts={session};
    if(reset){
      const admin=await db.collection('admin_users').findOne({email},opts);if(!admin)throw new Error('No matching admin account.');
      await db.collection('admin_users').updateOne({_id:admin._id},{$set:{password_hash:await hashPassword(password),password_changed_at:new Date().toISOString()}},opts);
      await db.collection('admin_sessions').deleteMany({admin_id:admin._id},opts);
      await db.collection('support_sessions').deleteMany({admin_id:admin._id},opts);
      await db.collection('audit_logs').insertOne({_id:newId(),actor_role:'cli',actor_id:'local-operator',action:'admin.password.reset',resource_id:admin._id,created_at:new Date().toISOString()},opts);
    }else{
      const lock=await db.collection('bootstrap_locks').findOneAndUpdate({_id:'first-admin'},{$setOnInsert:{created_at:new Date().toISOString()}},{...opts,upsert:true,returnDocument:'before'});
      if(lock||await db.collection('admin_users').countDocuments({},opts))throw new Error('An admin already exists. Bootstrap is disabled.');
      await db.collection('admin_users').insertOne({_id:newId(),email,password_hash:await hashPassword(password),role,account_status:'ACTIVE',created_at:new Date().toISOString()},opts);
    }
  });}finally{await session.endSession();}
}
async function main(){
  const reset=process.argv.includes('--reset-password'),email=process.env.OSF_ADMIN_EMAIL,password=process.env.OSF_ADMIN_PASSWORD;
  if(reset&&process.env.OSF_ADMIN_RESET_CONFIRM!==email)throw new Error('For reset, OSF_ADMIN_RESET_CONFIRM must exactly match OSF_ADMIN_EMAIL.');
  const role=process.env.OSF_ADMIN_ROLE||'SUPER_ADMIN';
  const repos=await createRepositories();try{await bootstrapAdmin(repos.conn,{email,password,reset,role});console.log(reset?'Admin password reset; all sessions revoked.':'First admin created.');}finally{await repos.conn.close();}
  console.log('Clear bootstrap credentials from the process environment.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
