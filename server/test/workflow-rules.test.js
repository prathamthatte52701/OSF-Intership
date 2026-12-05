import test from 'node:test';
import assert from 'node:assert/strict';
import { criteria,weightedScore,ranks,startDeadline,DAY,challengeInput,isActiveChallenge,effectiveDeadline } from '../workflowRules.js';
import { sessionPolicy,sessionCookie,protectOrigin } from '../sessions.js';
import { companyStudent } from '../privacy.js';
import { csvCell,dateFilter } from '../analytics.js';
import { assertTransition } from '../repositories/mongo/governance.js';
import { validLogo } from '../logos.js';
test('criteria enforce complete weightage, positive finite marks and bounded length',()=>{
  const valid=[{name:'Quality',maximumMarks:20,weightage:60},{name:'Delivery',maximumMarks:10,weightage:40}];
  const c=criteria(valid);assert.equal(weightedScore(c,[{criterionId:'1',marks:10},{criterionId:'2',marks:10}],true),70);
  for(const x of [[],[{name:'Bad',maximumMarks:0,weightage:100}],[{name:'Bad',maximumMarks:10,weightage:99}],[{name:'Bad',maximumMarks:Infinity,weightage:100}]])assert.throws(()=>criteria(x));
  for(const scores of [[{criterionId:'1',marks:21}],[{criterionId:'3',marks:1}],[{criterionId:'1',marks:1},{criterionId:'1',marks:1}],[{criterionId:'1',marks:'1'}]])assert.throws(()=>weightedScore(c,scores,false));
  assert.throws(()=>weightedScore(c,[],true));assert.equal(weightedScore(c,[],false),0);
});
test('ranking ties share competition rank and cannot select candidates',()=>{const input=[{application_id:'a',weighted_total:90},{application_id:'b',weighted_total:90},{application_id:'c',weighted_total:50}];assert.deepEqual(ranks(input).map(r=>r.rank),[1,1,3]);assert.equal(input[0].rank,undefined);});
test('start timer caps late starts and rejects expired or invalid deadlines',()=>{const now=Date.now();assert.equal(startDeadline(now,2,new Date(now+2*DAY).toISOString()),new Date(now+2*DAY).toISOString());assert.equal(startDeadline(now,3,new Date(now+2*DAY).toISOString()),new Date(now+2*DAY).toISOString());for(const end of [now,now-1])assert.throws(()=>startDeadline(now,1,new Date(end).toISOString()),{status:409});assert.throws(()=>startDeadline(now,1,'invalid'),{status:409});});

test('active and effective deadline boundaries are strict and preserve compensated task time',()=>{
 const now=Date.now(),iso=n=>new Date(n).toISOString();
 for(const offset of [-1,0,1])assert.equal(isActiveChallenge({status:'PUBLISHED',overall_deadline:iso(now+offset)},now),offset>0);
 for(const status of ['DRAFT','PAUSED','CLOSED','SUSPENDED','ARCHIVED'])assert.equal(isActiveChallenge({status,overall_deadline:iso(now+DAY)},now),false);
 assert.equal(isActiveChallenge({status:'PUBLISHED',overall_deadline:'invalid'},now),false);
 assert.equal(effectiveDeadline({individual_deadline:iso(now+2*DAY)},{overall_deadline:iso(now+DAY)}),iso(now+DAY));
 assert.equal(effectiveDeadline({individual_deadline:iso(now+2*DAY)},{overall_deadline:iso(now+3*DAY)}),iso(now+2*DAY));
 assert.equal(effectiveDeadline({individual_deadline:null},{overall_deadline:iso(now+DAY)}),null);
});
test('session lifetimes and persistent cookie rules are role-specific',()=>{
  for(const role of ['company','student']){assert.equal(sessionPolicy(role).seconds,43200);assert.equal(sessionPolicy(role,true).seconds,2592000);assert.ok(!sessionCookie(role,'test').includes('Max-Age'));assert.match(sessionCookie(role,'test',true),/Max-Age=2592000/);}
  assert.equal(sessionPolicy('admin').seconds,14400);assert.throws(()=>sessionPolicy('admin',true));assert.throws(()=>sessionPolicy('student','true'));assert.match(sessionCookie('admin','',false,true),/Max-Age=0/);
});
test('origin protection rejects foreign origins and cross-site browser requests',()=>{for(const headers of [{origin:'https://evil.example'},{'sec-fetch-site':'cross-site'}]){let error;protectOrigin({method:'POST',get:k=>headers[k]},null,e=>error=e);assert.equal(error.status,403);}let error;protectOrigin({method:'POST',get:()=>undefined},null,e=>error=e);assert.equal(error,undefined);});
test('company student DTO excludes all private and unknown nested data',()=>{const p=companyStudent({id:'s',fullName:'S',skills:['JS'],email:'secret',college:'private',resumeReference:'private',projects:[{id:'p',title:'P',description:'voluntarily shared',projectUrl:'https://example.test',private:'secret'}]});assert.deepEqual(Object.keys(p),['id','fullName','skills','projects']);assert.equal(p.projects[0].private,undefined);});
test('CSV escapes formulas, quotes and newlines; date filters reject invalid ranges',()=>{assert.equal(csvCell('=SUM(A1)'),`"'=SUM(A1)"`);assert.equal(csvCell('a"b'),`"a""b"`);assert.throws(()=>dateFilter({from:'bad'},'created_at'));assert.throws(()=>dateFilter({from:'2026-02-01',to:'2026-01-01'},'created_at'));});
test('approval lifecycle never jumps pending to approved or rejected to approved',()=>{assertTransition('PENDING_APPROVAL','UNDER_REVIEW');assertTransition('SUSPENDED','APPROVED');assert.throws(()=>assertTransition('PENDING_APPROVAL','APPROVED'),{status:409});assert.throws(()=>assertTransition('REJECTED','APPROVED'),{status:409});});
test('logo validation rejects short/spoofed files and unsupported image types',()=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1sAAAAASUVORK5CYII=','base64');
  assert.equal(validLogo(png,'image/png'),true);assert.equal(validLogo(png,'image/jpeg'),false);assert.equal(validLogo(png.subarray(0,20),'image/png'),false);assert.equal(validLogo(Buffer.from('<svg/>'),'image/svg+xml'),false);assert.equal(validLogo(Buffer.alloc(2*1024*1024+1),'image/png'),false);
});
test('date-only analytics ranges include the full selected end day',()=>{assert.deepEqual(dateFilter({from:'2026-12-05',to:'2026-12-05'},'applied_at'),{applied_at:{$gte:'2026-12-05T00:00:00.000Z',$lte:'2026-12-05T23:59:59.999Z'}});});


test('admin and public mutation origins are isolated by route',()=>{
  const before={APP_ORIGIN:process.env.APP_ORIGIN,ADMIN_APP_ORIGIN:process.env.ADMIN_APP_ORIGIN};
  process.env.APP_ORIGIN='http://localhost:3000';process.env.ADMIN_APP_ORIGIN='http://localhost:4000';
  try{
    for(const [originalUrl,origin,allowed]of [['/api/auth/login','http://localhost:3000',true],['/api/admin/auth/login','http://localhost:4000',true],['/api/admin/auth/login','http://localhost:3000',false],['/api/auth/login','http://localhost:4000',false],['/api/admin/auth/login','http://evil.example',false]]){
      let error;protectOrigin({method:'POST',originalUrl,get:key=>key==='origin'?origin:undefined},null,e=>error=e);
      assert.equal(error?.status,allowed?undefined:403);
    }
  }finally{for(const [key,value]of Object.entries(before))if(value===undefined)delete process.env[key];else process.env[key]=value;}
});
