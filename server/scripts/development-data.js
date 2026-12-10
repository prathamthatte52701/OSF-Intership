import '../env.js';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {BSON} from 'mongodb';
import {connectMongo} from '../repositories/mongo/connect.js';
import {createMongoRepositories} from '../repositories/mongo/index.js';
import {newId,newUserId,hashPassword,validatePassword} from '../security.js';
import {SUPPORT_ROLE} from '../roles.js';
import {generatePassword} from './seed-demo.js';
import {registrationV2,POLICIES,COMPANY_SIZES} from '../registration.js';
import {validateRegistration} from '../validation.js';
import {challengeInput} from '../workflowRules.js';
const root=fileURLToPath(new URL('../..',import.meta.url));
const legacyCompanies=['NimbusLoop Technologies','Kiranaflow Labs','GreenGrid Energy Tech','Quillstack Media','Bharat Bytes Pvt Ltd'];
const legacyStudents=['Ananya Verma','Rahul Deshmukh','Sneha Nair','Mohit Agarwal','Priya Rao'];
const ownedCollections=['companies','users','otp_challenges','sessions','student_users','student_otp_challenges','student_sessions','students','student_skills','student_projects','challenges','applications','submissions','submission_files','evaluations','saved_students','skill_assessments','skill_assessment_questions','skill_assessment_attempts','admin_users','admin_sessions','approval_history','audit_logs','notifications','private_data_requests','private_data_grants','announcements','registration_logos','company_logos','company_password_resets','bootstrap_locks','development_metadata','contact_requests','support_sessions'];
const slug=s=>s.toLowerCase().replace(/[^a-z]+/g,'');
const isDevelopmentName=name=>/^osf_(dev|demo|test)_[a-zA-Z0-9_-]+$/.test(name);
const developmentMarker=db=>db.collection('development_metadata').findOne({_id:'osf-development',repository:'prathamthatte52701/OSF-Intership'});
export async function identifyDevelopmentDatabase(conn){
  if(process.env.NODE_ENV==='production')throw new Error('Production data must never be reset.');
  const db=conn.db,name=db.databaseName;
  const marker=await developmentMarker(db);
  const co=await db.collection('companies').find({},{projection:{company_name:1,email:1}}).toArray(),students=await db.collection('students').find({},{projection:{full_name:1}}).toArray(),users=await db.collection('student_users').find({},{projection:{email:1}}).toArray();
  const legacy=co.length===5&&co.every(c=>legacyCompanies.includes(c.company_name)&&c.email===`hr@${slug(c.company_name)}.test`)&&students.length===5&&students.every(s=>legacyStudents.includes(s.full_name))&&users.length===5&&users.every(u=>legacyStudents.some(n=>u.email===`${slug(n)}@student.test`));
  const named=isDevelopmentName(name);
  if(!(named||name==='test'&&(marker||legacy)))throw new Error('Target is not a positively identified OSF development database. No data changed.');
  const names=(await db.listCollections({},{nameOnly:true}).toArray()).map(x=>x.name).filter(n=>!n.startsWith('system.'));
  for(const n of names)if(!ownedCollections.includes(n)&&await db.collection(n).countDocuments({}))throw new Error('Unrelated data exists in this database. No data changed.');
  return {database:name,identity:legacy?'verified legacy OSF demo fingerprint':marker?'OSF development marker':'explicit isolated OSF development/test name',collections:names};
}
export async function backupDevelopmentDatabase(conn,identity,base=resolve(root,'server/data/backups')){
  const dir=resolve(base,`${identity.database}-${new Date().toISOString().replace(/[:.]/g,'-')}`);await mkdir(dir,{recursive:true});const manifest={database:identity.database,identity:identity.identity,createdAt:new Date().toISOString(),collections:[]};
  for(const n of identity.collections){const docs=await conn.db.collection(n).find({}).toArray();const indexes=await conn.db.collection(n).indexes();const file=encodeURIComponent(n);await writeFile(resolve(dir,`${file}.json`),BSON.EJSON.stringify(docs,null,2),{mode:0o600});await writeFile(resolve(dir,`${file}.indexes.json`),BSON.EJSON.stringify(indexes,null,2),{mode:0o600});const readback=BSON.EJSON.parse(await readFile(resolve(dir,`${file}.json`),'utf8'));if(readback.length!==docs.length)throw new Error('Backup verification failed. No cleanup performed.');manifest.collections.push({name:n,count:docs.length,indexes:indexes.length});}
  await writeFile(resolve(dir,'manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});return {directory:dir,manifest};
}
export async function installDevelopmentFixtures(conn){
  await identifyDevelopmentDatabase(conn);
  if(!conn.supportsTransactions)throw new Error('Development reset requires a replica set for an all-or-nothing update.');
  const ts=new Date().toISOString(),now=Date.now(),day=86400000,data=Object.fromEntries(ownedCollections.map(n=>[n,[]])),credentials=[];
  const companies=[['NimbusLoop Technologies','Aarav Mehta','Indore','Madhya Pradesh','452010'],['Kiranaflow Labs','Isha Kulkarni','Pune','Maharashtra','411045'],['GreenGrid Energy Tech','Rohan Iyer','Bengaluru','Karnataka','560038']];
  const companyIds=[];for(let i=0;i<3;i++){
    const [name,contact,city,state,postal]=companies[i],id=newId(),uid=newUserId(),password=generatePassword(),email=`hr@${slug(name)}.test`;
    const fields={companyName:name,contactName:contact,email,phone:`+91981000000${i+1}`,country:'India',countryCode:'IN',state,city,postal,address1:`${i+1} Development Road`,industry:'Information Technology',companySize:COMPANY_SIZES[i],description:`${name} is a synthetic OSF development company for exploring practical hiring workflows.`,designation:'Founder',termsAccepted:true,privacyAccepted:true,termsVersion:POLICIES.terms,privacyVersion:POLICIES.privacy};const d={...validateRegistration(fields),...registrationV2(fields,ts)};companyIds.push(id);
    const approval=i<2?'APPROVED':'PENDING_APPROVAL';data.companies.push({_id:id,company_name:d.companyName,contact_name:d.contactName,email:d.email,phone_e164:d.phone,country:d.country,country_code:d.countryCode,state:d.state,city:d.city,postal:d.postal,address1:d.address1,address2:null,industry:d.industry,company_size:d.companySize,description:d.description,designation:d.designation,policy_acceptance:d.policyAcceptance,status:'VERIFIED',approval_status:approval,created_at:ts,verified_at:ts,fixture_kind:'development',duplicate_name_key:slug(name)});
    data.users.push({_id:newId(),company_id:id,user_id:uid,password_hash:await hashPassword(password),email_verified:1,password_setup_status:'COMPLETED',must_change_password:0,created_at:ts});credentials.push({role:'company',name,login:uid,email,password,approval});
    data.approval_history.push({_id:newId(),company_id:id,actor_role:'development-fixture',actor_id:'local-operator',previous_status:'PENDING_APPROVAL',new_status:approval,reason:'Explicit synthetic development fixture; not a real approval.',created_at:ts});
  }
  const studentIds=[];const students=[['Ananya Verma',['React','JavaScript','Node']],['Rahul Deshmukh',['Python','SQL','Node']],['Sneha Nair',['Figma','Accessibility','Research']]];
  for(const [name,skills]of students){const id=newId(),accountId=newId(),password=generatePassword(),email=`${slug(name)}@student.test`;studentIds.push(id);data.student_users.push({_id:accountId,email,password_hash:await hashPassword(password),email_verified:1,account_status:'ACTIVE',created_at:ts,fixture_kind:'development'});data.students.push({_id:id,account_id:accountId,full_name:name,college:'OSF Demonstration Institute',degree:'Computer Science',graduation_year:2027,location:'India',about:'Synthetic development profile for exploring the OSF platform.',profile_visible:1,created_at:ts,updated_at:ts,fixture_kind:'development'});for(const skill of skills)data.student_skills.push({_id:newId(),student_id:id,skill,created_at:ts});data.student_projects.push({_id:newId(),student_id:id,title:'Accessible task tracker',description:'A synthetic portfolio example with readable workflows.',project_url:'https://example.com',created_at:ts,updated_at:ts});credentials.push({role:'student',name,login:email,password});}
  const adminId=newId(),adminPassword=generatePassword();data.admin_users.push({_id:adminId,email:'admin@osf.example.test',password_hash:await hashPassword(adminPassword),role:'SUPER_ADMIN',account_status:'ACTIVE',created_at:ts,fixture_kind:'development'});credentials.push({role:'admin',name:'OSF Development Admin',login:'admin@osf.example.test',password:adminPassword});data.bootstrap_locks.push({_id:'first-admin',created_at:ts});
  for(let i=0;i<3;i++){const id=newId(),input=challengeInput({roleTitle:['Build an accessible dashboard','Create a reliable API','Design a useful student workflow'][i],taskDescription:'Build a small, well-documented solution with clear validation and accessible interactions. Include the source code and your implementation notes.',requiredSkills:i===1?['Node','SQL']:['React','JavaScript'],challengeType:i===2?'SKILL_DEVELOPMENT':'HIRING',domain:'Software & Product',expectedDeliverables:'Source code, a working demonstration, and clear setup instructions.',difficulty:'INTERMEDIATE',opportunityType:'PROJECT',allowedSubmissionFormats:['LINK','PDF','TXT','ZIP','PNG','JPG'],isPaid:false,candidateCount:5,applicationOpensAt:new Date(now-day).toISOString(),applicationClosesAt:new Date(now+7*day).toISOString(),overallDeadline:new Date(now+21*day).toISOString(),individualTaskDurationDays:7,evaluationCriteria:[{name:'Correctness',maximumMarks:10,weightage:60},{name:'Clarity & accessibility',maximumMarks:10,weightage:40}]});data.challenges.push({_id:id,company_id:companyIds[i%2],...input,status:i===2?'DRAFT':'PUBLISHED',accepted_count:i===0?1:0,created_at:ts,updated_at:ts,fixture_kind:'development'});}
  const applications=[['PENDING',studentIds[0],data.challenges[0]._id],['ACCEPTED',studentIds[1],data.challenges[0]._id],['PENDING',studentIds[2],data.challenges[1]._id]];for(const [status,student_id,challenge_id]of applications)data.applications.push({_id:newId(),student_id,challenge_id,status,applied_at:ts,created_at:ts,updated_at:ts,individual_deadline:null,started_at:null,...status==='ACCEPTED'?{decided_at:ts,accepted_at:ts}:{}});
  data.development_metadata.push({_id:'osf-development',repository:'prathamthatte52701/OSF-Intership',fixture_version:2,installed_at:ts});
  data.audit_logs.push({_id:newId(),actor_role:'cli',actor_id:'local-operator',action:'development.fixtures.install',resource_id:conn.db.databaseName,created_at:ts});
  const session=conn.client.startSession();try{await session.withTransaction(async()=>{for(const n of ownedCollections)await conn.db.collection(n).deleteMany({},{session});for(const [n,docs]of Object.entries(data))if(docs.length)await conn.db.collection(n).insertMany(docs,{session});});}finally{await session.endSession();}
  return credentials;
}
// Two accounts, so the access trail can tell two investigators apart.
export const SUPPORT_ACCOUNTS=Object.freeze([{name:'Nisha Menon',email:'nisha.menon@support.osf-demo.test'},{name:'Farhan Sheikh',email:'farhan.sheikh@support.osf-demo.test'}]);
// The shared local password lives only in the ignored credentials file in the repository root.
export async function sharedDevelopmentPassword(file=resolve(root,'DEMO_ACCOUNTS.md')){
  const found=(await readFile(file,'utf8')).match(/^## Shared demo password\s+`([^`\r\n]+)`/m);if(!found)throw new Error('No shared password found in the credentials file.');return found[1];
}
// Insert-only: nothing is updated or removed, so the reset's unrelated-data sweep does not apply. The target must
// still be a positively identified development database, and never production.
export async function installSupportAccounts(conn,{password}){
  if(process.env.NODE_ENV==='production')throw new Error('Refusing to add development accounts in production.');
  const db=conn.db;
  if(!(isDevelopmentName(db.databaseName)||db.databaseName==='test'&&await developmentMarker(db)))throw new Error('Target is not a positively identified OSF development database. No data changed.');
  if(!conn.supportsTransactions)throw new Error('Account creation requires a replica set.');
  if(!validatePassword(password))throw new Error('The shared password does not meet the password rules.');
  const password_hash=await hashPassword(password),ts=new Date().toISOString(),created=[];
  const session=conn.client.startSession();
  try{await session.withTransaction(async()=>{
    created.length=0;
    for(const {name,email} of SUPPORT_ACCOUNTS){
      const found=await db.collection('admin_users').findOne({email},{session});
      if(found){if(found.role!==SUPPORT_ROLE)throw new Error('An account with this email exists with another role. No data changed.');continue;}
      const id=newId();
      await db.collection('admin_users').insertOne({_id:id,email,full_name:name,password_hash,role:SUPPORT_ROLE,account_status:'ACTIVE',two_factor_enabled:false,created_at:ts,fixture_kind:'development'},{session});
      await db.collection('audit_logs').insertOne({_id:newId(),actor_role:'cli',actor_id:'local-operator',action:'development.support_account.create',resource_id:id,created_at:ts},{session});
      created.push(email);
    }
  });}finally{await session.endSession();}
  return created;
}
async function main(){
  // A mistyped flag must never fall through to the destructive reset.
  const unknown=process.argv.slice(2).filter(a=>!a.startsWith('--database=')&&a!=='--execute'&&a!=='--support-accounts');
  if(unknown.length)throw new Error(`Unknown argument: ${unknown.join(' ')}. No data changed.`);
  const name=process.argv.find(a=>a.startsWith('--database='))?.slice(11);if(!name||!process.argv.includes('--execute')){console.log('Dry run only. Specify --database=<verified-development-db> --execute to back up and replace OSF development fixtures, or add --support-accounts to only add the two Support Investigator accounts.');return;}
  if(process.env.NODE_ENV==='production')throw new Error('Refusing production reset.');
  if(process.argv.includes('--support-accounts')){const target=await connectMongo({dbName:name});try{const created=await installSupportAccounts(target,{password:await sharedDevelopmentPassword()});console.log(JSON.stringify({database:name,created,alreadyPresent:SUPPORT_ACCOUNTS.length-created.length}));}finally{await target.close();}return;}
  const conn=await connectMongo({dbName:name});try{const identity=await identifyDevelopmentDatabase(conn);const backup=await backupDevelopmentDatabase(conn,identity);await createMongoRepositories(conn);const credentials=await installDevelopmentFixtures(conn);const credentialPath=resolve(root,'server/data/development-credentials.json');await writeFile(credentialPath,JSON.stringify({database:name,generatedAt:new Date().toISOString(),accounts:credentials},null,2),{mode:0o600});const counts={companies:await conn.db.collection('companies').countDocuments({}),students:await conn.db.collection('student_users').countDocuments({}),admins:await conn.db.collection('admin_users').countDocuments({})};if(counts.companies!==3||counts.students!==3||counts.admins!==1)throw new Error('Final account-count verification failed.');console.log(JSON.stringify({database:name,identity:identity.identity,backup:backup.directory,counts,credentialsFile:credentialPath,indexesPreserved:true},null,2));}finally{await conn.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
