import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {skip,useThrowawayDb} from '../testSupport/mongo.js';
import {createMongoRepositories} from '../repositories/mongo/index.js';
import {identifyDevelopmentDatabase,backupDevelopmentDatabase,installDevelopmentFixtures} from '../scripts/development-data.js';
import {verifyPassword} from '../security.js';
import {POLICIES} from '../registration.js';
test('development reset verifies target, backs up before replacement, retains indexes and installs exactly 3/3/1',{skip},async()=>{
  const conn=await useThrowawayDb();
  try{
    await createMongoRepositories(conn);
    await conn.db.collection('companies').insertOne({_id:'prior-demo',email:'prior@example.test',company_name:'Prior demo'});
    const indexesBefore=(await conn.db.collection('companies').indexes()).map(i=>i.name).sort();
    const fakeDb={databaseName:'unidentified',collection:conn.db.collection.bind(conn.db)};
    await assert.rejects(identifyDevelopmentDatabase({...conn,db:fakeDb}),/positively identified/);
    await conn.db.collection('unrelated').insertOne({_id:'preserve'});await assert.rejects(identifyDevelopmentDatabase(conn),/Unrelated data/);assert.equal(await conn.db.collection('companies').countDocuments({}),1);await conn.db.collection('unrelated').deleteOne({_id:'preserve'});
    const identity=await identifyDevelopmentDatabase(conn),backup=await backupDevelopmentDatabase(conn,identity);
    const manifest=JSON.parse(await readFile(join(backup.directory,'manifest.json'),'utf8'));assert.equal(manifest.collections.find(c=>c.name==='companies').count,1);
    const prior=JSON.parse(await readFile(join(backup.directory,'companies.json'),'utf8'));assert.equal(prior[0]._id,'prior-demo');
    const credentials=await installDevelopmentFixtures(conn);
    assert.equal(await conn.db.collection('companies').countDocuments({}),3);assert.equal(await conn.db.collection('student_users').countDocuments({}),3);assert.equal(await conn.db.collection('admin_users').countDocuments({}),1);assert.equal(credentials.length,7);
    for(const company of await conn.db.collection('companies').find({},{projection:{policy_acceptance:1}}).toArray()){
      assert.equal(company.policy_acceptance.termsVersion,POLICIES.terms);assert.equal(company.policy_acceptance.privacyVersion,POLICIES.privacy);assert.ok(Number.isFinite(Date.parse(company.policy_acceptance.acceptedAt)));
    }
    assert.deepEqual((await conn.db.collection('companies').indexes()).map(i=>i.name).sort(),indexesBefore);
    for(const c of credentials){const coll=c.role==='company'?'users':c.role==='student'?'student_users':'admin_users',key=c.role==='company'?'user_id':'email';const row=await conn.db.collection(coll).findOne({[key]:c.login});assert.ok(await verifyPassword(row.password_hash,c.password));assert.equal(row.password,undefined);}
    const old=process.env.NODE_ENV;process.env.NODE_ENV='production';try{await assert.rejects(identifyDevelopmentDatabase(conn),/Production/);}finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old;}
  }finally{await conn.drop();}
});
