import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip,useThrowawayDb } from '../testSupport/mongo.js';
import { newId,newSecret,sha256,hashPassword } from '../security.js';
import { POLICIES,COMPANY_SIZES } from '../registration.js';
import { sweepReminders } from '../notifications.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
import { createWorkflowRepo } from '../repositories/mongo/workflow.js';
import { frdWork } from '../testSupport/frdWork.js';
import { companyEvaluationRecord } from '../testSupport/companyEvaluation.js';
process.env.NODE_ENV='test';process.env.OTP_HMAC_SECRET='integration-only-pepper-32-characters-long';process.env.APP_ORIGIN='http://localhost:3000';
const mongo=await useThrowawayDb(),db=mongo?.db;
const {app,closeDatabase}=mongo?await import('../index.js'):{};
const server=app&&createServer(app);if(server){app.set('trust proxy','loopback');await new Promise(r=>server.listen(0,'127.0.0.1',r));}
const root=server&&`http://127.0.0.1:${server.address().port}/api`,pw='StrongPass!2026';let ip=1;
const sent=[];const mail=await import('../mail.js');mail.setMailSenderForTests(async m=>{sent.push(m);});
async function api(path,{method='GET',cookie,body,headers={},raw}={}){const r=await fetch(root+path,{method,headers:{'x-forwarded-for':`198.51.100.${ip++%240+1}`,...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{}),...headers},body:body?JSON.stringify(body):raw});const json=r.headers.get('content-type')?.includes('application/json');return {status:r.status,body:json?await r.json():await r.text(),headers:r.headers,cookie:r.headers.get('set-cookie')?.split(';')[0]};}
test.after(async()=>{if(server)await new Promise(r=>server.close(r));if(closeDatabase)await closeDatabase();if(mongo)await mongo.drop();});
async function fixture(label,approval='APPROVED'){
  const company=newId(),account=newId(),token=newSecret(),admin=newId(),adminToken=newSecret(),student=newId(),studentAccount=newId(),studentToken=newSecret(),timestamp=new Date().toISOString();
  await db.collection('companies').insertOne({_id:company,company_name:`Company ${label}`,email:`${label}@company.test`,status:'VERIFIED',verified_at:timestamp,approval_status:approval,created_at:timestamp,country:'India',country_code:'IN',state:'Maharashtra',city:'Pune',postal:'411001',address1:'1 Main Road',contact_name:'Owner Test'});
  await db.collection('users').insertOne({_id:account,company_id:company,user_id:`OSF-${label}`,password_hash:await hashPassword(pw),password_setup_status:'COMPLETED',email_verified:1});
  await db.collection('sessions').insertOne({token_hash:sha256(token),user_id:account,expires_at:Date.now()+43200000,expires_at_date:new Date(Date.now()+43200000)});
  await db.collection('admin_users').insertOne({_id:admin,email:`${label}@admin.test`,password_hash:await hashPassword(pw),account_status:'ACTIVE'});
  await db.collection('admin_sessions').insertOne({_id:newId(),admin_id:admin,token_hash:sha256(adminToken),expires_at:Date.now()+14400000,expires_at_date:new Date(Date.now()+14400000)});
  await db.collection('student_users').insertOne({_id:studentAccount,email:`${label}@student.test`,password_hash:await hashPassword(pw),email_verified:1,account_status:'ACTIVE',created_at:timestamp});
  await db.collection('students').insertOne({_id:student,account_id:studentAccount,full_name:'Student Name',college:'PRIVATE COLLEGE',degree:'PRIVATE DEGREE',resume_reference:'PRIVATE RESUME',location:'PRIVATE LOCATION',profile_visible:1,updated_at:timestamp});
  await db.collection('student_skills').insertOne({_id:newId(),student_id:student,skill:'Node'});
  await db.collection('student_projects').insertOne({_id:newId(),student_id:student,title:'Previous work',project_url:'https://example.test/project'});
  await db.collection('student_sessions').insertOne({token_hash:sha256(studentToken),student_user_id:studentAccount,expires_at:Date.now()+43200000,expires_at_date:new Date(Date.now()+43200000)});
  return {company,account,admin,student,studentAccount,companyCookie:`osf_session=${token}`,adminCookie:`osf_admin_session=${adminToken}`,studentCookie:`osf_student_session=${studentToken}`,label};
}
function challengeBody(extra={}){const now=Date.now(),day=86400000;return {roleTitle:'Build a useful application',taskDescription:'Create a working application with clear documentation.',requiredSkills:['Node'],challengeType:'HIRING',domain:'Software',expectedDeliverables:'Source code and documentation',difficulty:'INTERMEDIATE',opportunityType:'INTERNSHIP',allowedSubmissionFormats:['LINK','TXT'],candidateCount:1,applicationOpensAt:new Date(now-day).toISOString(),applicationClosesAt:new Date(now+5*day).toISOString(),overallDeadline:new Date(now+10*day).toISOString(),individualTaskDurationDays:1,evaluationCriteria:[{name:'Quality',maximumMarks:10,weightage:100}],...extra};}
async function createChallenge(f,extra={}){const c=await api('/company/challenges',{method:'POST',cookie:f.companyCookie,body:challengeBody(extra)});assert.equal(c.status,201,JSON.stringify(c.body));const id=c.body.challenge.id;assert.equal((await api(`/company/challenges/${id}/publish`,{method:'POST',cookie:f.companyCookie})).status,200);return id;}
test('V2 registration: policy consent, metadata, unique email, OTP/setup architecture and logo authorization',{skip},async()=>{
  const options=await api('/registration-options');assert.ok(options.body.industries.length>30);
  const body={companyName:'Fresh Company',industry:'Information Technology',companySize:COMPANY_SIZES[0],description:'Building useful software applications.',designation:'Founder',country:'India',countryCode:'IN',state:'Maharashtra',city:'Pune',postal:'411001',address1:'Main Road',contactName:'First Owner',email:'fresh@gmail.com',phone:'+919876543210',termsAccepted:true,privacyAccepted:true,termsVersion:POLICIES.terms,privacyVersion:POLICIES.privacy};
  assert.equal((await api('/registrations',{method:'POST',body:{...body,termsAccepted:false}})).status,400);
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=','base64');
  const logo=await api('/registration-logo',{method:'POST',headers:{'content-type':'image/png'},raw:image});assert.equal(logo.status,201);body.logoReference=logo.body.logoReference;
  const reg=await api('/registrations',{method:'POST',body});assert.equal(reg.status,201);
  assert.equal((await api('/registrations',{method:'POST',body:{...body,email:'FRESH@GMAIL.COM'}})).status,409);
  assert.equal((await api('/registrations',{method:'POST',body:{...body,email:'replayed@company.test'}})).status,409);
  const otp=sent.at(-1).text.match(/code is (\d{6})/)[1];assert.equal((await api(`/registrations/${reg.body.registrationId}/verify-email`,{method:'POST',body:{otp}})).status,200);
  const token=new URL(sent.at(-1).text.match(/https?:\/\/\S+/)[0]).searchParams.get('token');assert.equal((await api('/auth/setup-password',{method:'POST',body:{token,password:pw,confirmation:pw}})).status,200);
  const c=await db.collection('companies').findOne({_id:reg.body.registrationId});assert.equal(c.approval_status,'PENDING_APPROVAL');assert.equal(c.policy_acceptance.termsVersion,POLICIES.terms);assert.ok(c.policy_acceptance.acceptedAt);
  const user=await db.collection('users').findOne({company_id:c._id});const login=await api('/auth/login',{method:'POST',body:{userId:user.user_id,password:pw}});assert.equal(login.status,200);assert.ok(!login.headers.get('set-cookie').includes('Max-Age'));
  assert.equal((await api('/company/challenges',{cookie:login.cookie})).status,403);
  assert.equal((await api('/company/logo',{method:'PUT',cookie:login.cookie,headers:{'content-type':'image/png'},raw:Buffer.from('wrong')})).status,400);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=','base64');assert.equal((await api('/company/logo',{method:'PUT',cookie:login.cookie,headers:{'content-type':'image/png'},raw:png})).status,200);
  assert.equal((await api('/company/logo',{cookie:login.cookie})).status,200);assert.equal((await api('/company/logo')).status,401);
});
test('approval transitions, cross-role guards, remember me, sessions, origin protection',{skip},async()=>{
  const f=await fixture('approval','PENDING_APPROVAL');
  assert.equal((await api('/admin/companies',{cookie:f.companyCookie})).status,401);assert.equal((await api('/company/challenges',{cookie:f.adminCookie})).status,401);
  assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status:'APPROVED'}})).status,409);
  for(const status of ['UNDER_REVIEW','MORE_INFORMATION_REQUIRED'])assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status,reason:'Please clarify the identity details'}})).status,200);
  assert.equal((await api('/company/approval/resubmit',{method:'POST',cookie:f.companyCookie,body:{reason:'Updated our details'}})).status,200);
  for(const status of ['UNDER_REVIEW','APPROVED'])assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status}})).status,200);
  assert.equal((await api('/company/challenges',{cookie:f.companyCookie})).status,200);
  const remembered=await api('/auth/login',{method:'POST',body:{userId:`OSF-${f.label}`,password:pw,rememberMe:true}});assert.match(remembered.headers.get('set-cookie'),/Max-Age=2592000/);
  assert.equal((await api('/admin/auth/login',{method:'POST',body:{email:`${f.label}@admin.test`,password:pw,rememberMe:true}})).status,400);
  const admin=await api('/admin/auth/login',{method:'POST',body:{email:`${f.label}@admin.test`,password:pw}});assert.equal(admin.status,200);
  const sessions=await api('/admin/auth/sessions',{cookie:admin.cookie});assert.ok(sessions.body.sessions.some(s=>s.current));assert.ok(!JSON.stringify(sessions.body).includes('token_hash'));
  assert.equal((await api('/auth/logout-all',{method:'POST',cookie:f.companyCookie,headers:{origin:'https://evil.test'}})).status,403);
  assert.equal((await api('/auth/logout-all',{method:'POST',cookie:f.companyCookie})).status,200);assert.equal((await api('/auth/session',{cookie:remembered.cookie})).status,401);
});
test('acceptance, withdrawal, start timer, submission, evaluation immutability, ranking and suspension',{skip},async()=>{
  const f=await fixture('workflow'),other=await fixture('other');const id=await createChallenge(f);
  const apply=await api(`/student/challenges/${id}/accept`,{method:'POST',cookie:f.studentCookie});assert.equal(apply.status,201);const aid=apply.body.application.id;assert.equal(apply.body.application.individualDeadline,null);
  assert.equal((await api(`/student/challenges/${id}/accept`,{method:'POST',cookie:f.studentCookie})).status,409);
  assert.equal((await api(`/student/applications/${aid}/start`,{method:'POST',cookie:other.studentCookie})).status,404,'another student cannot start this task');
  assert.equal((await api(`/company/applications/${aid}/accept`,{method:'POST',cookie:other.companyCookie})).status,404);
  assert.equal((await api(`/company/applications/${aid}/accept`,{method:'POST',cookie:f.companyCookie})).status,404,'decision D1: the company accept route no longer exists');
  assert.equal((await api(`/student/applications/${aid}/start`,{method:'POST',cookie:f.studentCookie,body:{startedAt:'1990-01-01'}})).status,200);
  assert.equal((await api(`/student/applications/${aid}/withdraw`,{method:'POST',cookie:f.studentCookie})).status,409);
  assert.equal((await api(`/company/challenges/${id}`,{method:'PUT',cookie:f.companyCookie,body:{expectedDeliverables:'Changed material requirements'}})).status,409);
  assert.equal((await api(`/student/applications/${aid}/draft`,{method:'PUT',cookie:f.studentCookie,body:{githubUrl:'https://example.test/work'}})).status,200);
  assert.equal((await api(`/student/applications/${aid}/submission`,{method:'PUT',cookie:f.studentCookie,body:{ ...frdWork,githubUrl:'https://example.test/work'}})).status,200);
  assert.equal((await api(`/company/applications/${aid}/evaluation/publish`,{method:'POST',cookie:f.companyCookie,body:{scores:[{criterionId:'1',marks:8}]}})).status,403,'decision D2: company scoring is read-only');
  await db.collection('applications').updateOne({_id:aid},{$set:{individual_deadline:new Date(Date.now()-1000).toISOString()}});
  assert.equal((await api(`/student/applications/${aid}/submission`,{method:'PUT',cookie:f.studentCookie,body:{ ...frdWork,githubUrl:'https://example.test/late'}})).status,409);
  assert.equal((await api(`/company/applications/${aid}/evaluation`,{method:'PUT',cookie:f.companyCookie,body:{scores:[],internalNotes:'PRIVATE COMPANY NOTES'}})).status,403,'decision D2: company scoring is read-only');
  await companyEvaluationRecord(db,{application:aid,challenge:id,company:f.company,publish:false,internalNotes:'PRIVATE COMPANY NOTES'});
  const privateStudent=await api('/student/applications',{cookie:f.studentCookie});assert.ok(!JSON.stringify(privateStudent.body).includes('PRIVATE COMPANY NOTES'));assert.equal(privateStudent.body.applications.find(a=>a.id===aid).evaluation,null);
  assert.equal((await api(`/company/applications/${aid}/evaluation/publish`,{method:'POST',cookie:f.companyCookie,body:{scores:[{criterionId:'1',marks:8}],feedback:'Good work'}})).status,403,'decision D2: company scoring is read-only');
  await companyEvaluationRecord(db,{application:aid,challenge:id,company:f.company,internalNotes:'PRIVATE COMPANY NOTES'});
  assert.equal((await api(`/company/challenges/${id}/rankings`,{cookie:f.companyCookie})).body.rankings[0].rank,1);
  // Decision D2: OSF records the outcome through the admin status path.
  for(const status of ['UNDER_REVIEW','SHORTLISTED','PENDING_COMPANY_EVALUATION','SELECTED'])assert.equal((await api(`/admin/applications/${aid}/status`,{method:'POST',cookie:f.adminCookie,body:{status}})).status,200,status);
  assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status:'SUSPENDED',reason:'Identity review needed'}})).status,200);
  assert.equal((await api('/company/challenges',{cookie:f.companyCookie})).status,403);assert.equal((await db.collection('challenges').findOne({_id:id})).status,'SUSPENDED');assert.ok(await db.collection('submissions').findOne({application_id:aid}));
  assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status:'APPROVED'}})).status,200);
  assert.equal((await api(`/company/challenges/${id}/resume`,{method:'POST',cookie:f.companyCookie})).status,409);
  assert.equal((await api(`/admin/companies/${f.company}/challenges/${id}/resume`,{method:'POST',cookie:f.adminCookie,body:{reason:'Identity confirmed'}})).status,200);
});
test('privacy default views, explicit consent, scoped grants and withdrawal; notification ownership and CSV',{skip},async()=>{
  const f=await fixture('privacy'),other=await fixture('privacy-other');const id=await createChallenge(f);const ts=new Date().toISOString(),aid=newId();await db.collection('applications').insertOne({_id:aid,challenge_id:id,student_id:f.student,status:'SUBMITTED',candidate_outcome:'SELECTED',applied_at:ts,individual_deadline:ts});
  for(const path of ['/company/talent','/company/saved-students',`/company/talent/${f.student}`,`/company/applications/${aid}/student`,`/company/applications/${aid}`]){const a=await api(path,{cookie:f.companyCookie});assert.equal(a.status,200);assert.ok(!JSON.stringify(a.body).includes('PRIVATE '),path);assert.ok(!JSON.stringify(a.body).includes(`${f.label}@student.test`),path);}
  assert.equal((await api('/company/talent?college=PRIVATE',{cookie:f.companyCookie})).status,403);
  assert.equal((await api('/company/private-data-requests',{method:'POST',cookie:other.companyCookie,body:{studentId:f.student,fields:['email'],reason:'Need contact for hiring'}})).status,403);
  const request=await api('/company/private-data-requests',{method:'POST',cookie:f.companyCookie,body:{studentId:f.student,fields:['email'],reason:'Need contact for hiring'}});assert.equal(request.status,201);const rid=request.body.request.id;
  assert.equal((await api('/company/private-data-requests',{method:'POST',cookie:f.companyCookie,body:{studentId:f.student,fields:['email'],reason:'Duplicate request for contact'}})).status,409);
  assert.equal((await api(`/admin/private-data-requests/${rid}/approve`,{method:'POST',cookie:f.adminCookie})).status,409);
  assert.equal((await api(`/admin/private-data-requests/${rid}/request-consent`,{method:'POST',cookie:f.adminCookie})).status,200);
  assert.equal((await api(`/student/private-data-requests/${rid}/consent`,{method:'POST',cookie:other.studentCookie,body:{accept:true}})).status,409);
  assert.equal((await api(`/student/private-data-requests/${rid}/consent`,{method:'POST',cookie:f.studentCookie,body:{accept:true}})).status,200);
  assert.equal((await api(`/admin/private-data-requests/${rid}/approve`,{method:'POST',cookie:f.adminCookie,body:{fields:['email','college']}})).status,200);
  assert.deepEqual(Object.keys((await api(`/company/private-data-requests/${rid}/data`,{cookie:f.companyCookie})).body.data),['email']);
  assert.equal((await api(`/company/private-data-requests/${rid}/data`,{cookie:other.companyCookie})).status,403);
  assert.equal((await api(`/student/private-data-requests/${rid}/withdraw`,{method:'POST',cookie:f.studentCookie})).status,200);assert.equal((await api(`/company/private-data-requests/${rid}/data`,{cookie:f.companyCookie})).status,403);
  const notifications=await api('/student/notifications',{cookie:f.studentCookie});assert.ok(notifications.body.notifications.length>0);const nid=notifications.body.notifications[0].id;
  assert.equal((await api(`/student/notifications/${encodeURIComponent(nid)}/read`,{method:'POST',cookie:other.studentCookie})).status,404);
  assert.equal((await api('/student/notifications/read-all',{method:'POST',cookie:f.studentCookie})).status,200);assert.equal((await api('/student/notifications/unread-count',{cookie:f.studentCookie})).body.count,0);
  const csv=await api(`/company/challenges/${id}/results.csv`,{cookie:f.companyCookie});assert.equal(csv.status,200);assert.ok(!csv.body.includes('PRIVATE'));assert.ok(!csv.body.includes('@student.test'));assert.equal((await api(`/company/challenges/${id}/results.csv`,{cookie:other.companyCookie})).status,404);
  for(const [role,cookie]of [['student',f.studentCookie],['company',f.companyCookie],['admin',f.adminCookie]])assert.equal((await api(`/${role}/dashboard`,{cookie})).status,200);
});
test('concurrent acceptance is capacity-safe; withdrawal releases one slot; failures roll back',{skip},async()=>{
  const f=await fixture('race'),s2=await fixture('race-two'),s3=await fixture('race-three');const id=await createChallenge(f);
  // Decision D1: three students race to accept the single place themselves.
  const decisions=await Promise.all([f,s2,s3].map(s=>api(`/student/challenges/${id}/accept`,{method:'POST',cookie:s.studentCookie})));
  const applicants=[f,s2,s3].map((s,i)=>({student:s,application:decisions[i].body?.application?.id}));
  assert.equal(decisions.filter(x=>x.status===201).length,1);assert.equal(decisions.filter(x=>x.status===409).length,2);assert.equal((await db.collection('challenges').findOne({_id:id})).accepted_count,1);
  const winner=applicants[decisions.findIndex(x=>x.status===201)];assert.equal((await api(`/student/applications/${winner.application}/withdraw`,{method:'POST',cookie:winner.student.studentCookie})).status,200);assert.equal((await db.collection('challenges').findOne({_id:id})).accepted_count,0);
  const pending=applicants.find(a=>a!==winner),g=createGovernanceRepo(mongo),w=createWorkflowRepo(mongo,{...g,notify:async()=>{throw new Error('injected notification failure');}});
  await assert.rejects(w.accept(id,pending.student.student),/injected/);assert.equal((await db.collection('challenges').findOne({_id:id})).accepted_count,0);assert.equal(await db.collection('applications').countDocuments({challenge_id:id,student_id:pending.student.student}),0,'failed accept rolls back');
  const retried=await api(`/student/challenges/${id}/accept`,{method:'POST',cookie:pending.student.studentCookie});assert.equal(retried.status,201);pending.application=retried.body.application.id;
  assert.equal((await api(`/company/challenges/${id}/pause`,{method:'POST',cookie:f.companyCookie})).status,200);
  assert.equal((await api(`/student/applications/${pending.application}/start`,{method:'POST',cookie:pending.student.studentCookie})).status,200);
  assert.equal((await api(`/company/challenges/${id}/resume`,{method:'POST',cookie:f.companyCookie})).status,200);
});
test('durable reminders deduplicate across restarts; suspension preserves tasks; account/session restrictions',{skip},async()=>{
  const f=await fixture('reminders');const id=await createChallenge(f),aid=newId(),now=Date.now();await db.collection('applications').insertOne({_id:aid,challenge_id:id,student_id:f.student,status:'IN_PROGRESS',individual_deadline:new Date(now+1800000).toISOString(),started_at:new Date(now-1000).toISOString(),applied_at:new Date(now-2000).toISOString()});
  await sweepReminders(mongo,createGovernanceRepo(mongo),now);await sweepReminders(mongo,createGovernanceRepo(mongo),now);
  assert.equal(await db.collection('notifications').countDocuments({account_id:f.student,event:{$in:['DEADLINE_24H','DEADLINE_1H']}}),1);
  assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status:'SUSPENDED',reason:'Review needed'}})).status,200);
  await db.collection('challenges').updateOne({_id:id},{$set:{suspended_at:new Date(now-3600000).toISOString()}});await db.collection('applications').updateOne({_id:aid},{$set:{individual_deadline:new Date(now-600000).toISOString()}});
  assert.equal((await api('/student/applications',{cookie:f.studentCookie})).body.applications.find(a=>a.id===aid).status,'IN_PROGRESS');
  assert.equal((await api(`/student/applications/${aid}/draft`,{method:'PUT',cookie:f.studentCookie,body:{supportingInformation:'Preserved'}})).status,409);
  for(const [path,body]of [[`/admin/companies/${f.company}/approval`,{status:'APPROVED'}],[`/admin/companies/${f.company}/challenges/${id}/resume`,{reason:'Review completed'}]])assert.equal((await api(path,{method:'POST',cookie:f.adminCookie,body})).status,200);
  assert.ok(Date.parse((await db.collection('applications').findOne({_id:aid})).individual_deadline)>now);
  assert.equal((await api(`/admin/students/${f.studentAccount}/status`,{method:'POST',cookie:f.adminCookie,body:{status:'SUSPENDED',reason:'Account review'}})).status,200);assert.equal((await api('/student/profile',{cookie:f.studentCookie})).status,401);
  await db.collection('sessions').updateMany({user_id:f.account},{$set:{expires_at:Date.now()-1}});assert.equal((await api('/auth/session',{cookie:f.companyCookie})).status,401);
});
test('company password reset rotates credentials, rejects reused codes and revokes all sessions',{skip},async()=>{
  const f=await fixture('reset');assert.equal((await api('/auth/forgot-password',{method:'POST',body:{email:`${f.label}@company.test`}})).status,200);const code=sent.at(-1).text.match(/code is (\d{6})/)[1];
  assert.equal((await api('/auth/reset-password',{method:'POST',body:{email:`${f.label}@company.test`,otp:code,newPassword:'NewStrongPass!2026'}})).status,200);
  assert.equal((await api('/auth/session',{cookie:f.companyCookie})).status,401);assert.equal((await api('/auth/reset-password',{method:'POST',body:{email:`${f.label}@company.test`,otp:code,newPassword:'NewStrongPass!2026'}})).status,410);
  assert.equal((await api('/auth/login',{method:'POST',body:{userId:`OSF-${f.label}`,password:'NewStrongPass!2026'}})).status,200);
});
test('closed challenges preserve participant time during company suspension without reopening',{skip},async()=>{
  const f=await fixture('closed-hold'),id=await createChallenge(f);const applied=await api(`/student/challenges/${id}/accept`,{method:'POST',cookie:f.studentCookie}),aid=applied.body.application.id;
  assert.equal((await api(`/student/applications/${aid}/start`,{method:'POST',cookie:f.studentCookie})).status,200);assert.equal((await api(`/company/challenges/${id}/close`,{method:'POST',cookie:f.companyCookie})).status,200);
  assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status:'SUSPENDED',reason:'Company review'}})).status,200);
  const now=Date.now();await db.collection('companies').updateOne({_id:f.company},{$set:{suspended_at:new Date(now-3600000).toISOString()}});await db.collection('applications').updateOne({_id:aid},{$set:{individual_deadline:new Date(now-600000).toISOString()}});
  const state=(await api('/student/applications',{cookie:f.studentCookie})).body.applications.find(a=>a.id===aid);assert.equal(state.status,'IN_PROGRESS');assert.equal(state.companySuspended,true);
  assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status:'APPROVED'}})).status,200);assert.equal((await db.collection('challenges').findOne({_id:id})).status,'CLOSED');assert.ok(Date.parse((await db.collection('applications').findOne({_id:aid})).individual_deadline)>now);
  assert.equal((await api(`/admin/companies/${f.company}/challenges/${id}/resume`,{method:'POST',cookie:f.adminCookie,body:{reason:'Must not reopen closed work'}})).status,409);
});
test('major identity reapproval holds active work; minor profile edits keep approval',{skip},async()=>{
  const f=await fixture('identity-hold'),id=await createChallenge(f),aid=(await api(`/student/challenges/${id}/accept`,{method:'POST',cookie:f.studentCookie})).body.application.id;
  await api(`/student/applications/${aid}/start`,{method:'POST',cookie:f.studentCookie});
  const fields={industry:'Information Technology',companySize:COMPANY_SIZES[0],description:'A clear development company description.',designation:'Founder',phone:'+919876543210'};
  const minor=await api('/company/registration',{method:'PUT',cookie:f.companyCookie,body:{...fields,designation:'Founder'}});
  // Adding a previously absent designation is itself an identity change.
  assert.equal(minor.status,200);assert.equal(minor.body.requiresReapproval,true);assert.equal((await db.collection('challenges').findOne({_id:id})).status,'SUSPENDED');
  assert.equal((await api(`/student/applications/${aid}/draft`,{method:'PUT',cookie:f.studentCookie,body:{supportingInformation:'Preserve work'}})).status,409);
  for(const status of ['UNDER_REVIEW','APPROVED'])assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status}})).status,200);
  assert.equal((await db.collection('challenges').findOne({_id:id})).status,'SUSPENDED');assert.equal((await api(`/admin/companies/${f.company}/challenges/${id}/resume`,{method:'POST',cookie:f.adminCookie,body:{reason:'Reapproval confirmed'}})).status,200);
  const updated=await api('/company/registration',{method:'PUT',cookie:f.companyCookie,body:{description:'A minor description correction with unchanged legal identity.'}});assert.equal(updated.status,200);assert.equal(updated.body.requiresReapproval,false);assert.equal((await db.collection('companies').findOne({_id:f.company})).approval_status,'APPROVED');
});
test('repeated resubmissions notify admins separately and rejected reapplication is controlled',{skip},async()=>{
  const f=await fixture('resubmit','PENDING_APPROVAL'),mailBefore=sent.length;
  for(let i=0;i<2;i++){
    for(const status of ['UNDER_REVIEW','MORE_INFORMATION_REQUIRED'])assert.equal((await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status,reason:'Please clarify application identity'}})).status,200);
    assert.equal((await api('/company/approval/resubmit',{method:'POST',cookie:f.companyCookie,body:{reason:'Corrected application details'}})).status,200);
  }
  const notices=await db.collection('notifications').find({role:'admin',account_id:f.admin,event:'COMPANY_RESUBMITTED'}).toArray();assert.equal(notices.length,2);assert.ok(notices.every(n=>n.destination===`/admin/companies/${f.company}`));assert.equal(sent.length,mailBefore);
  for(const status of ['UNDER_REVIEW','REJECTED'])await api(`/admin/companies/${f.company}/approval`,{method:'POST',cookie:f.adminCookie,body:{status,reason:'Review rejection with explanation'}});
  const resubmit=()=>api('/company/approval/resubmit',{method:'POST',cookie:f.companyCookie,body:{reason:'Request reconsideration',reapply:true}});assert.equal((await resubmit()).status,409);
  await db.collection('companies').updateOne({_id:f.company},{$set:{approval_changed_at:new Date(Date.now()-25*3600000).toISOString()}});assert.equal((await resubmit()).status,200);assert.equal((await db.collection('companies').findOne({_id:f.company})).reapplication_count,1);
  await db.collection('companies').updateOne({_id:f.company},{$set:{approval_status:'REJECTED',approval_changed_at:new Date(Date.now()-25*3600000).toISOString(),reapplication_count:3}});assert.equal((await resubmit()).status,409);
});
