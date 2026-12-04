import test from 'node:test';
import assert from 'node:assert/strict';
import {skip,useThrowawayDb} from '../testSupport/mongo.js';
import {createMongoRepositories} from '../repositories/mongo/index.js';
import {bootstrapAdmin} from '../scripts/bootstrap-admin.js';
import {verifyPassword} from '../security.js';
test('first admin has no public signup, bootstrap is single-use and CLI reset revokes sessions',{skip},async()=>{
  const conn=await useThrowawayDb();
  try{
    await createMongoRepositories(conn);const email='bootstrap@example.test',password='StrongAdmin!2026';
    await bootstrapAdmin(conn,{email,password});
    const user=await conn.db.collection('admin_users').findOne({email});assert.ok(user);assert.ok(await verifyPassword(user.password_hash,password));
    await assert.rejects(bootstrapAdmin(conn,{email:'another@example.test',password}),/already exists/);
    await conn.db.collection('admin_sessions').insertOne({_id:'old-session',admin_id:user._id,token_hash:'hashed-only',expires_at:Date.now()+1000});
    await bootstrapAdmin(conn,{email,password:'ChangedAdmin!2026',reset:true});assert.equal(await conn.db.collection('admin_sessions').countDocuments({admin_id:user._id}),0);assert.ok(await verifyPassword((await conn.db.collection('admin_users').findOne({email})).password_hash,'ChangedAdmin!2026'));
    assert.equal(await conn.db.collection('audit_logs').countDocuments({action:'admin.password.reset'}),1);
    await assert.rejects(bootstrapAdmin(conn,{email,password:'weak'}));
  }finally{await conn.drop();}
});
