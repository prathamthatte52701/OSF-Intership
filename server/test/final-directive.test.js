import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {skip,useThrowawayDb} from '../testSupport/mongo.js';
import {newId,newSecret,sha256} from '../security.js';
import {challengeInput} from '../workflowRules.js';
import {sweepReminders} from '../notifications.js';
import {createGovernanceRepo} from '../repositories/mongo/governance.js';
import { frdWork } from '../testSupport/frdWork.js';
process.env.NODE_ENV='test';process.env.OTP_HMAC_SECRET='final-directive-only-secret-at-least-32-chars';
const mongo=await useThrowawayDb(),db=mongo?.db;
const {app,closeDatabase}=mongo?await import('../index.js'):{};
const server=app&&createServer(app);if(server){app.set('trust proxy','loopback');await new Promise(r=>server.listen(0,'127.0.0.1',r));}
const base=server&&`http://127.0.0.1:${server.address().port}/api`;let ip=0;
async function api(path,{method='GET',cookie,body}={}){const r=await fetch(base+path,{method,headers:{'content-type':'application/json','x-forwarded-for':`192.0.2.${++ip%240+1}`,...cookie?{cookie}:{}},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
test.after(async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await closeDatabase?.();await mongo?.drop();});
async function fixture(){
 const company=newId(),user=newId(),student=newId(),account=newId(),admin=newId(),challenge=newId(),application=newId(),ts=new Date().toISOString(),companyToken=newSecret(),studentToken=newSecret(),adminToken=newSecret();
 await db.collection('companies').insertOne({_id:company,company_name:'Directive Company',email:`${company}@company.test`,approval_status:'APPROVED',status:'VERIFIED',verified_at:ts,created_at:ts});
 await db.collection('users').insertOne({_id:user,company_id:company,user_id:`OSF-${user}`,email_verified:1,password_setup_status:'COMPLETED'});
 await db.collection('student_users').insertOne({_id:account,email:`${account}@student.test`,email_verified:1,account_status:'ACTIVE'});
 await db.collection('students').insertOne({_id:student,account_id:account,full_name:'Directive Student',profile_visible:1});
 await db.collection('admin_users').insertOne({_id:admin,email:`${admin}@admin.test`,account_status:'ACTIVE'});
 for(const [collection,owner,token]of [['sessions',{user_id:user},companyToken],['student_sessions',{student_user_id:account},studentToken],['admin_sessions',{admin_id:admin},adminToken]])await db.collection(collection).insertOne({_id:newId(),...owner,token_hash:sha256(token),expires_at:Date.now()+3600000,expires_at_date:new Date(Date.now()+3600000)});
 const input=challengeInput({roleTitle:'Directive test challenge',taskDescription:'Build and document a useful application.',requiredSkills:['Node'],challengeType:'HIRING',domain:'Software',expectedDeliverables:'Code and documentation',candidateCount:5,applicationOpensAt:new Date(Date.now()-86400000).toISOString(),applicationClosesAt:new Date(Date.now()+86400000).toISOString(),overallDeadline:new Date(Date.now()+5*86400000).toISOString(),individualTaskDurationDays:2,evaluationCriteria:[{name:'Quality',maximumMarks:10,weightage:100}],allowedSubmissionFormats:['LINK','TXT']});
 await db.collection('challenges').insertOne({_id:challenge,company_id:company,...input,status:'PUBLISHED',accepted_count:1,created_at:ts,updated_at:ts});
 await db.collection('applications').insertOne({_id:application,challenge_id:challenge,student_id:student,status:'ACCEPTED',applied_at:ts,started_at:null,individual_deadline:null});
 return {company,student,admin,challenge,application,companyCookie:`osf_session=${companyToken}`,studentCookie:`osf_student_session=${studentToken}`,adminCookie:`osf_admin_session=${adminToken}`};
}

test('Bug 01: lifecycle start restrictions and existing work after manual closure',{skip},async()=>{
 const f=await fixture();
 for(const status of ['CLOSED','SUSPENDED','ARCHIVED','DRAFT']){await db.collection('challenges').updateOne({_id:f.challenge},{$set:{status}});assert.equal((await api(`/student/applications/${f.application}/start`,{method:'POST',cookie:f.studentCookie})).status,409,`${status} blocks direct start`);assert.equal((await db.collection('applications').findOne({_id:f.application})).status,'ACCEPTED');assert.equal((await api(`/student/challenges/${f.challenge}/accept`,{method:'POST',cookie:f.studentCookie})).status,409);}
 await db.collection('challenges').updateOne({_id:f.challenge},{$set:{status:'PUBLISHED',overall_deadline:new Date(Date.now()-1).toISOString()}});assert.equal((await api(`/student/applications/${f.application}/start`,{method:'POST',cookie:f.studentCookie})).status,409);
 await db.collection('challenges').updateOne({_id:f.challenge},{$set:{status:'CLOSED',overall_deadline:new Date(Date.now()+86400000).toISOString()}});await db.collection('applications').updateOne({_id:f.application},{$set:{status:'IN_PROGRESS',started_at:new Date().toISOString(),individual_deadline:new Date(Date.now()+3600000).toISOString()}});
 assert.equal((await api(`/student/applications/${f.application}/submission`,{method:'PUT',cookie:f.studentCookie,body:{ ...frdWork,githubUrl:'https://example.test/work'}})).status,200,'already-started work can submit after manual closure');
 await db.collection('challenges').updateOne({_id:f.challenge},{$set:{status:'SUSPENDED'}});assert.equal((await api(`/student/applications/${f.application}/submission`,{method:'PUT',cookie:f.studentCookie,body:{ ...frdWork,githubUrl:'https://example.test/revision'}})).status,409);
});

test('Bug 02: late starts, effective deadlines and published-evaluation decision gate',{skip},async()=>{
 const f=await fixture(),overall=new Date(Date.now()+4*3600000).toISOString();
 await db.collection('challenges').updateOne({_id:f.challenge},{$set:{overall_deadline:overall}});
 const offer=await api(`/student/applications/${f.application}/start`,{method:'POST',cookie:f.studentCookie});assert.equal(offer.status,409);assert.equal(offer.body.code,'LATE_START_CONFIRMATION_REQUIRED');
 const start=await api(`/student/applications/${f.application}/start`,{method:'POST',cookie:f.studentCookie,body:{acceptShortenedWindow:true}});assert.equal(start.status,200,'confirmed late start receives remaining time');assert.equal(start.body.application.individualDeadline,overall);
 const submit=()=>api(`/student/applications/${f.application}/submission`,{method:'PUT',cookie:f.studentCookie,body:{ ...frdWork,githubUrl:'https://example.test/work'}});
 assert.equal((await submit()).status,200);assert.equal((await submit()).status,200,'early submission remains editable');
 const evaluation={scores:[{criterionId:'1',marks:8}],feedback:'Useful work.'};
 for(const suffix of ['', '/publish'])assert.equal((await api(`/company/applications/${f.application}/evaluation${suffix}`,{method:suffix?'POST':'PUT',cookie:f.companyCookie,body:evaluation})).status,403,'decision D2: company scoring is read-only');
 for(const outcome of ['SHORTLISTED','SELECTED','NOT_SELECTED'])assert.equal((await api(`/company/applications/${f.application}/decision`,{method:'POST',cookie:f.companyCookie,body:{outcome}})).status,403,'decision D2: OSF records outcomes');
 await db.collection('challenges').updateOne({_id:f.challenge},{$set:{status:'CLOSED'}});assert.equal((await submit()).status,200,'manual closure does not remove existing window');
 await db.collection('applications').updateOne({_id:f.application},{$set:{individual_deadline:new Date(Date.now()-1).toISOString()}});
 assert.equal((await api(`/company/applications/${f.application}/evaluation`,{method:'PUT',cookie:f.companyCookie,body:evaluation})).status,403,'decision D2: company scoring is read-only');
 assert.equal((await api(`/company/applications/${f.application}/decision`,{method:'POST',cookie:f.companyCookie,body:{outcome:'SELECTED'}})).status,403,'decision D2: OSF records outcomes');
 assert.equal((await api(`/company/applications/${f.application}/evaluation/publish`,{method:'POST',cookie:f.companyCookie,body:evaluation})).status,403,'decision D2: company scoring is read-only');
 for(const outcome of ['SHORTLISTED','SELECTED','NOT_SELECTED'])assert.equal((await api(`/company/applications/${f.application}/decision`,{method:'POST',cookie:f.companyCookie,body:{outcome}})).status,403,'decision D2: even after publication the company cannot set outcomes');
 assert.equal((await submit()).status,409);
 const other=await fixture();await db.collection('applications').updateOne({_id:other.application},{$set:{status:'IN_PROGRESS',started_at:new Date().toISOString(),individual_deadline:new Date(Date.now()+86400000).toISOString()}});await db.collection('challenges').updateOne({_id:other.challenge},{$set:{overall_deadline:new Date(Date.now()-1).toISOString()}});
 assert.equal((await api(`/student/applications/${other.application}/submission`,{method:'PUT',cookie:other.studentCookie,body:{ ...frdWork,githubUrl:'https://example.test/late'}})).status,409,'overall cap is independently enforced');
});

test('Bug 03: student decline and admin denial notify correct recipients without private release',{skip},async()=>{
 const f=await fixture(),body={studentId:f.student,fields:['email'],reason:'Contact the selected hiring candidate.'};
 assert.equal((await api('/company/private-data-requests',{method:'POST',cookie:f.companyCookie,body})).status,403);
 await db.collection('applications').updateOne({_id:f.application},{$set:{status:'SUBMITTED',candidate_outcome:'SELECTED'}});
 const created=await api('/company/private-data-requests',{method:'POST',cookie:f.companyCookie,body});assert.equal(created.status,201);const id=created.body.request.id;
 assert.equal((await api('/company/private-data-requests',{method:'POST',cookie:f.companyCookie,body})).status,409);
 assert.equal((await api(`/admin/private-data-requests/${id}/approve`,{method:'POST',cookie:f.adminCookie})).status,409);
 await api(`/admin/private-data-requests/${id}/request-consent`,{method:'POST',cookie:f.adminCookie});
 assert.equal((await api(`/student/private-data-requests/${id}/consent`,{method:'POST',cookie:f.studentCookie,body:{accept:false}})).status,200);
 assert.ok(await db.collection('notifications').findOne({role:'company',account_id:f.company,event:'CONSENT_DECLINED'}));
 const again=await api('/company/private-data-requests',{method:'POST',cookie:f.companyCookie,body}),deniedId=again.body.request.id;
 const reason='The stated purpose is not sufficient for release.';
 assert.equal((await api(`/admin/private-data-requests/${deniedId}/deny`,{method:'POST',cookie:f.companyCookie,body:{reason}})).status,401);
 assert.equal((await api(`/admin/private-data-requests/${deniedId}/deny`,{method:'POST',cookie:f.adminCookie,body:{reason:'x'}})).status,400);
 const denial=await api(`/admin/private-data-requests/${deniedId}/deny`,{method:'POST',cookie:f.adminCookie,body:{reason,internalNotes:'CONFIDENTIAL_INTERNAL'}});assert.equal(denial.status,200);
 for(const [role,account]of [['company',f.company],['student',f.student]]){const rows=await db.collection('notifications').find({role,account_id:account,event:'PRIVATE_DATA_DENIED'}).toArray();assert.equal(rows.length,1);assert.ok(rows[0].message.includes(reason));assert.equal(rows[0].message.includes('CONFIDENTIAL_INTERNAL'),false);assert.ok(rows[0].destination.endsWith(`/requests/${deniedId}`));}
 assert.equal((await api(`/admin/private-data-requests/${deniedId}/deny`,{method:'POST',cookie:f.adminCookie,body:{reason}})).status,409);
 assert.equal((await api(`/admin/private-data-requests/${deniedId}/approve`,{method:'POST',cookie:f.adminCookie})).status,409);
 assert.equal((await api(`/company/private-data-requests/${deniedId}/data`,{cookie:f.companyCookie})).status,403);assert.equal(await db.collection('private_data_grants').countDocuments({request_id:deniedId}),0);
 const unrelated=await fixture();assert.equal((await api(`/student/private-data-requests/${deniedId}/consent`,{method:'POST',cookie:unrelated.studentCookie,body:{accept:true}})).status,409);
});

test('Bug 04: all roles paginate 0/20/21/100/125 notifications with global read ownership',{skip},async()=>{
 const f=await fixture(),outsider=await fixture();
 for(const role of ['company','student','admin']){
  const account=f[role],cookie=f[`${role}Cookie`],path=`/${role}/notifications`,filter={role,account_id:account};
  for(const size of [0,20,21,100,125]){
   await db.collection('notifications').deleteMany(filter);
   if(size)await db.collection('notifications').insertMany(Array.from({length:size},(_,i)=>({_id:`${account}-${String(i).padStart(3,'0')}`,role,account_id:account,event:'PAGINATION_TEST',message:'Owned update',destination:role==='company'?'/dashboard/notifications':`/${role}/notifications`,read_at:null,created_at:'2026-01-01T00:00:00.000Z'})));
   const seen=[];let cursor=null,pages=0;
   do{const result=await api(path+(cursor?`?cursor=${encodeURIComponent(cursor)}`:''),{cookie});assert.equal(result.status,200);assert.ok(result.body.notifications.length<=20);seen.push(...result.body.notifications.map(n=>n.id));cursor=result.body.nextCursor;assert.ok(++pages<=8);}while(cursor);
   assert.equal(seen.length,size);assert.equal(new Set(seen).size,size);assert.equal((await api(path+'/unread-count',{cookie})).body.count,size);
   if(size){assert.equal((await api(`${path}/${seen[0]}/read`,{method:'POST',cookie})).status,200);assert.equal((await api(path+'/unread-count',{cookie})).body.count,size-1);assert.equal((await api(`${path}/${seen[0]}/read`,{method:'POST',cookie:outsider[`${role}Cookie`]})).status,404);}
   await api(path+'/read-all',{method:'POST',cookie});assert.equal((await api(path+'/unread-count',{cookie})).body.count,0);assert.equal(await db.collection('notifications').countDocuments({...filter,read_at:null}),0);
  }
  assert.equal((await api(path+'?cursor=invalid',{cookie})).status,400);
 }
});

test('Bug 05: current reminder window only, restart dedupe, extensions and completed/suspended exclusions',{skip},async()=>{
 const f=await fixture(),now=Date.now(),filter={account_id:f.student,event:{$in:['DEADLINE_24H','DEADLINE_1H']}};
 for(const [remaining,event]of [[86400001,null],[86400000,'DEADLINE_24H'],[3600001,'DEADLINE_24H'],[3600000,'DEADLINE_1H'],[1,'DEADLINE_1H'],[0,null],[-1,null]]){
  await db.collection('notifications').deleteMany(filter);await db.collection('applications').updateOne({_id:f.application},{$set:{status:'IN_PROGRESS',individual_deadline:new Date(now+remaining).toISOString()}});
  await sweepReminders(mongo,createGovernanceRepo(mongo),now);await sweepReminders(mongo,createGovernanceRepo(mongo),now);
  const notifications=await db.collection('notifications').find(filter).toArray();assert.equal(notifications.length,event?1:0,`remaining ${remaining}`);if(event)assert.equal(notifications[0].event,event);
 }
 await db.collection('notifications').deleteMany(filter);
 await db.collection('applications').updateOne({_id:f.application},{$set:{status:'SUBMITTED',individual_deadline:new Date(now+1800000).toISOString()}});await sweepReminders(mongo,createGovernanceRepo(mongo),now);assert.equal(await db.collection('notifications').countDocuments(filter),0);
 await db.collection('applications').updateOne({_id:f.application},{$set:{status:'IN_PROGRESS'}});await db.collection('challenges').updateOne({_id:f.challenge},{$set:{status:'SUSPENDED'}});await sweepReminders(mongo,createGovernanceRepo(mongo),now);assert.equal(await db.collection('notifications').countDocuments(filter),0);
 await db.collection('challenges').updateOne({_id:f.challenge},{$set:{status:'CLOSED'}});await sweepReminders(mongo,createGovernanceRepo(mongo),now);assert.equal(await db.collection('notifications').countDocuments(filter),1);
 await db.collection('applications').updateOne({_id:f.application},{$set:{individual_deadline:new Date(now+7200000).toISOString()}});await sweepReminders(mongo,createGovernanceRepo(mongo),now);assert.equal(await db.collection('notifications').countDocuments(filter),2);
 await sweepReminders(mongo,createGovernanceRepo(mongo),now+5400000);await sweepReminders(mongo,createGovernanceRepo(mongo),now+5400000);assert.equal(await db.collection('notifications').countDocuments(filter),3);
});

test('Bug 06: every genuine status cycle notifies once; duplicates and suspensions preserve history',{skip},async()=>{
 const f=await fixture(),path=`/company/challenges/${f.challenge}`;
 const duplicate=await Promise.all([1,2].map(()=>api(path+'/pause',{method:'POST',cookie:f.companyCookie})));assert.deepEqual(duplicate.map(r=>r.status).sort(),[200,409]);
 for(const action of ['resume','pause','resume','close'])assert.equal((await api(path+'/'+action,{method:'POST',cookie:f.companyCookie})).status,200);
 const rows=await db.collection('notifications').find({account_id:f.student,event:'CHALLENGE_STATUS'}).toArray();assert.equal(rows.length,5);assert.equal(new Set(rows.map(n=>n.resource_id)).size,5);for(const n of rows)assert.equal(n.destination,`/student/applications/${f.application}`);
 assert.equal((await api(path+'/close',{method:'POST',cookie:f.companyCookie})).status,409);assert.equal(await db.collection('notifications').countDocuments({account_id:f.student,event:'CHALLENGE_STATUS'}),5);
 const held=await fixture(),approval=`/admin/companies/${held.company}/approval`;
 for(let i=0;i<2;i++){
  assert.equal((await api(approval,{method:'POST',cookie:held.adminCookie,body:{status:'SUSPENDED',reason:'A review is required.'}})).status,200);
  assert.equal((await api(approval,{method:'POST',cookie:held.adminCookie,body:{status:'SUSPENDED',reason:'A review is required.'}})).status,409);
  assert.equal((await api(approval,{method:'POST',cookie:held.adminCookie,body:{status:'APPROVED'}})).status,200);
  assert.equal((await api(`/admin/companies/${held.company}/challenges/${held.challenge}/resume`,{method:'POST',cookie:held.adminCookie,body:{reason:'Review complete.'}})).status,200);
 }
 assert.equal(await db.collection('notifications').countDocuments({account_id:held.student,event:'COMPANY_SUSPENDED'}),2);
 assert.equal(await db.collection('notifications').countDocuments({account_id:held.student,event:'CHALLENGE_RESUMED'}),2,'accepted students are also affected by resumption');
});

test('Bug 07: company/admin active counts and public listing honor deadlines without deleting history',{skip},async()=>{
 const f=await fixture(),original=await db.collection('challenges').findOne({_id:f.challenge}),now=Date.now(),ids=[];
 for(const [status,end]of [['PUBLISHED',now-1000],['PUBLISHED',now],['PAUSED',now+86400000],['CLOSED',now+86400000],['SUSPENDED',now+86400000],['ARCHIVED',now+86400000],['DRAFT',now+86400000]]){const id=newId();ids.push(id);await db.collection('challenges').insertOne({...original,_id:id,status,overall_deadline:new Date(end).toISOString()});}
 assert.equal((await api('/company/dashboard',{cookie:f.companyCookie})).body.activeChallenges,1);
 const expected=await db.collection('challenges').countDocuments({status:'PUBLISHED',overall_deadline:{$gt:new Date().toISOString()}});assert.equal((await api('/admin/dashboard',{cookie:f.adminCookie})).body.activeChallenges,expected);
 const listing=(await api('/challenges')).body.challenges;assert.ok(listing.some(c=>c.id===f.challenge));assert.equal(listing.some(c=>ids.includes(c.id)),false);
 assert.equal((await api(`/student/challenges/${ids[0]}/accept`,{method:'POST',cookie:f.studentCookie})).status,409,'expired overall deadline blocks direct application');
 const own=(await api('/company/challenges',{cookie:f.companyCookie})).body.challenges;assert.equal(own.filter(c=>c.isActive).length,1);assert.equal(own.length,8);
 assert.equal((await api(`/company/challenges/${ids[0]}/extend-deadline`,{method:'POST',cookie:f.companyCookie,body:{applicationClosesAt:new Date(now+86400000).toISOString(),overallDeadline:new Date(now+5*86400000).toISOString()}})).status,200);
 assert.equal((await api('/company/dashboard',{cookie:f.companyCookie})).body.activeChallenges,2);assert.equal(await db.collection('challenges').countDocuments({company_id:f.company}),8);
});
