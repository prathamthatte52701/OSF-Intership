import express from 'express';
import { cookieValue, newId, newSecret, newOtp, hashOtp, otpMatches, sha256, hashPassword, verifyPassword, verifyLoginPassword, validatePassword } from './security.js';
import { sessionCookie, sessionPolicy } from './sessions.js';
import { InputError, validateCompanyProfile } from './validation.js';
import { field, registrationV2, POLICIES } from './registration.js';
import { failedLoginLimiter, sendTooMany } from './rateLimits.js';
import { sessionErrorOptions } from './errors.js';
import { csvCell, dateFilter } from './analytics.js';

const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const ADMIN_ROLES = Object.freeze(['EVALUATOR', 'OSF_ADMIN', 'SUPER_ADMIN']);
export const adminRole = user => user.role === undefined ? 'SUPER_ADMIN' : user.role;
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!ADMIN_ROLES.includes(req.admin?.role) || !roles.includes(req.admin.role)) return next(new InputError('Your admin role does not permit this action.', 403));
    next();
  };
}
export function createGovernanceRouter({ conn, governance: g, requireCompanyAuth, requireStudentAuth, sendAdminOtp = async()=>{} }) {
  const r = express.Router(); const { db } = conn;
  const collection = n => db.collection(n);
  const adminAuth = route(async (req, res, next) => {
    const token = cookieValue(req, 'osf_admin_session');
    const session = token && await collection('admin_sessions').findOne({ token_hash: sha256(token), expires_at: { $gt: Date.now() } });
    const user = session && await collection('admin_users').findOne({ _id: session.admin_id, account_status: 'ACTIVE' });
    if (!user) throw new InputError('Admin sign-in required.', 401, sessionErrorOptions(req, 'admin'));
    req.admin = { id: user._id, email: user.email, name: user.full_name || user.name || 'OSF Admin', role: adminRole(user), sessionId: session._id };
    requireRole(...ADMIN_ROLES)(req, res, next);
  });
  r.post('/admin/auth/login', route(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    sessionPolicy('admin', req.body?.rememberMe ?? false);
    const wait = failedLoginLimiter.blockedFor(req, `admin:${email}`); if (wait) return sendTooMany(res, wait);
    const user = await collection('admin_users').findOne({ email, account_status: 'ACTIVE' });
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const verified = await verifyLoginPassword(user?.password_hash, password).catch(() => false);
    if (!user?.password_hash || !password || !verified) { failedLoginLimiter.fail(req, `admin:${email}`); throw new InputError('Email or password is incorrect.', 401); }
    failedLoginLimiter.reset(req, `admin:${email}`);
    if(user.two_factor_enabled===true){
      const code=newOtp(),pending=newSecret(),expires=Date.now()+5*60*1000;
      await collection('admin_login_challenges').insertOne({_id:newId(),token_hash:sha256(pending),admin_id:user._id,otp_hash:hashOtp(code).toString('hex'),expires_at:expires,expires_at_date:new Date(expires),remember_me:req.body?.rememberMe===true,created_at:new Date().toISOString()});
      try{await sendAdminOtp({to:user.email,otp:code});}catch{await collection('admin_login_challenges').deleteOne({token_hash:sha256(pending)});throw new InputError('The sign-in code could not be sent. Try again later.',503);}
      return res.json({twoFactorRequired:true,pendingToken:pending,expiresAt:new Date(expires).toISOString()});
    }
    const token = newSecret(); const expires = Date.now() + sessionPolicy('admin').seconds * 1000;
    await g.transaction(async opts=>{const current=await collection('admin_users').updateOne({_id:user._id,password_hash:user.password_hash,account_status:'ACTIVE'},{$inc:{login_revision:1}},opts);if(!current.matchedCount)throw new InputError('Credentials changed. Sign in again.',401);await collection('admin_sessions').insertOne({ _id: newId(), admin_id: user._id, token_hash: sha256(token), expires_at: expires, expires_at_date: new Date(expires), created_at: new Date().toISOString(), user_agent: (req.get('user-agent') || '').slice(0, 300) },opts);});
    res.setHeader('Set-Cookie', sessionCookie('admin', token)); res.json({ authenticated: true, expiresAt: new Date(expires).toISOString() });
  }));
  r.post('/admin/auth/login/verify-2fa',route(async(req,res)=>{
    const pending=String(req.body?.pendingToken||''),code=String(req.body?.code||'');
    const challenge=pending.length<=128&&await collection('admin_login_challenges').findOne({token_hash:sha256(pending),expires_at:{$gt:Date.now()}});
    const key=`admin-2fa:${challenge?.admin_id||sha256(pending)}`;
    const wait=failedLoginLimiter.blockedFor(req,key);if(wait)return sendTooMany(res,wait);
    if(!challenge||!/^[0-9]{6}$/.test(code)||!otpMatches(code,challenge.otp_hash)){failedLoginLimiter.fail(req,key);throw new InputError('The sign-in code is incorrect or expired.',401);}
    failedLoginLimiter.reset(req,key);const token=newSecret(),expires=Date.now()+sessionPolicy('admin',challenge.remember_me).seconds*1000;
    await g.transaction(async opts=>{const user=await collection('admin_users').findOne({_id:challenge.admin_id,account_status:'ACTIVE',two_factor_enabled:true},opts);if(!user)throw new InputError('Credentials changed. Sign in again.',401);const used=await collection('admin_login_challenges').deleteOne({_id:challenge._id,expires_at:{$gt:Date.now()}},opts);if(!used.deletedCount)throw new InputError('The sign-in code was already used.',401);await collection('admin_sessions').insertOne({_id:newId(),admin_id:user._id,token_hash:sha256(token),expires_at:expires,expires_at_date:new Date(expires),created_at:new Date().toISOString(),user_agent:(req.get('user-agent')||'').slice(0,300)},opts);});
    res.setHeader('Set-Cookie',sessionCookie('admin',token));res.json({authenticated:true,expiresAt:new Date(expires).toISOString()});
  }));
  r.get('/admin/auth/session', adminAuth, (req, res) => res.json({ authenticated: true, email: req.admin.email, name: req.admin.name, role: req.admin.role }));
  r.post('/admin/auth/logout', adminAuth, route(async (req, res) => { const token = cookieValue(req, 'osf_admin_session'); if (token) await collection('admin_sessions').deleteOne({ token_hash: sha256(token) }); res.setHeader('Set-Cookie', sessionCookie('admin', '', false, true)); res.json({ loggedOut: true }); }));
  r.post('/admin/auth/logout-all', adminAuth, route(async (req, res) => { await collection('admin_sessions').deleteMany({ admin_id: req.admin.id }); res.setHeader('Set-Cookie', sessionCookie('admin', '', false, true)); res.json({ loggedOut: true }); }));
  r.get('/admin/auth/sessions', adminAuth, route(async (req, res) => { const sessions = await collection('admin_sessions').find({ admin_id: req.admin.id, expires_at: { $gt: Date.now() } }, { projection: { token_hash: 0 } }).toArray(); res.json({ sessions: sessions.map(s => ({ id: s._id, current: s._id === req.admin.sessionId, userAgent: s.user_agent, createdAt: s.created_at, expiresAt: new Date(s.expires_at).toISOString() })) }); }));
  r.delete('/admin/auth/sessions/:id', adminAuth, route(async (req, res) => { const hit = await collection('admin_sessions').deleteOne({ _id: req.params.id, admin_id: req.admin.id }); if (!hit.deletedCount) throw new InputError('Session not found.', 404); res.json({ revoked: true }); }));
  r.get('/admin/settings', adminAuth, route(async(req,res)=>{const user=await collection('admin_users').findOne({_id:req.admin.id},{projection:{two_factor_enabled:1}});res.json({email:req.admin.email,twoFactorEnabled:user?.two_factor_enabled===true});}));
  r.post('/admin/auth/two-factor/request',adminAuth,route(async(req,res)=>{
    if(typeof req.body?.enabled!=='boolean')throw new InputError('Choose whether two-factor login is enabled.');
    const code=newOtp(),expires=Date.now()+5*60*1000;
    await collection('admin_users').updateOne({_id:req.admin.id},{$set:{two_factor_setup_hash:hashOtp(code).toString('hex'),two_factor_setup_enabled:req.body.enabled,two_factor_setup_expires_at:expires}});
    await sendAdminOtp({to:req.admin.email,otp:code});res.json({codeSent:true,expiresAt:new Date(expires).toISOString()});
  }));
  r.post('/admin/auth/two-factor/confirm',adminAuth,route(async(req,res)=>{
    const u=await collection('admin_users').findOne({_id:req.admin.id});
    if(!u?.two_factor_setup_hash||u.two_factor_setup_expires_at<=Date.now()||!/^\d{6}$/.test(String(req.body?.code||''))||!otpMatches(String(req.body.code),u.two_factor_setup_hash))throw new InputError('The confirmation code is incorrect or expired.',400);
    await g.transaction(async opts=>{const enabled=u.two_factor_setup_enabled===true,hit=await collection('admin_users').updateOne({_id:u._id,two_factor_setup_hash:u.two_factor_setup_hash},{$set:{two_factor_enabled:enabled},$unset:{two_factor_setup_hash:'',two_factor_setup_enabled:'',two_factor_setup_expires_at:''}},opts);if(!hit.matchedCount)throw new InputError('The confirmation code was already used.',409);await g.audit({role:'admin',id:u._id},'admin.two_factor.update',u._id,{previous_value:{enabled:u.two_factor_enabled===true},new_value:{enabled}},opts);});
    res.json({twoFactorEnabled:u.two_factor_setup_enabled===true});
  }));
  r.post('/admin/auth/change-password', adminAuth, route(async (req, res) => {
    const u = await collection('admin_users').findOne({ _id: req.admin.id });
    if (!await verifyPassword(u.password_hash, req.body?.currentPassword || '').catch(() => false)) throw new InputError('Current password is incorrect.', 400);
    if (!validatePassword(req.body?.newPassword) || req.body.newPassword === req.body.currentPassword) throw new InputError('Use a different strong password.');
    await g.transaction(async opts => { const changed=await collection('admin_users').updateOne({ _id: u._id,password_hash:u.password_hash }, { $set: { password_hash: await hashPassword(req.body.newPassword) } }, opts);if(!changed.matchedCount)throw new InputError('Credentials changed. Sign in again.',409);await collection('admin_sessions').deleteMany({ admin_id: u._id }, opts); });
    res.setHeader('Set-Cookie', sessionCookie('admin', '', false, true)); res.json({ changed: true });
  }));
  const adminView = u => ({ id: u._id, email: u.email, name: u.full_name || u.name || 'OSF Admin', role: adminRole(u), accountStatus: u.account_status, createdAt: u.created_at });
  // Serialize account-management transactions, including the last-super-admin check.
  const manageAdmins = (req, fn) => g.transaction(async opts => {
    await collection('bootstrap_locks').updateOne({ _id: 'admin-management' }, { $inc: { revision: 1 } }, { ...opts, upsert: true });
    const actor = await collection('admin_users').findOne({ _id: req.admin.id, account_status: 'ACTIVE' }, opts);
    requireRole('SUPER_ADMIN')({ admin: actor && { role: adminRole(actor) } }, null, error => { if (error) throw error; });
    return fn(opts);
  });
  r.get('/admin/users', adminAuth, requireRole('SUPER_ADMIN'), route(async (_req, res) => {
    const users = await collection('admin_users').find({}, { projection: { password_hash: 0 } }).sort({ created_at: -1, _id: 1 }).toArray();
    res.json({ users: users.map(adminView) });
  }));
  r.post('/admin/users', adminAuth, requireRole('SUPER_ADMIN'), route(async (req, res) => {
    const email = field(req.body?.email, 'Email', 3, 254).toLowerCase();
    const name = field(req.body?.name, 'Name', 1, 100), role = req.body?.role;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !ADMIN_ROLES.includes(role)) throw new InputError('Supply a valid email and admin role.');
    if (!validatePassword(req.body?.password)) throw new InputError('Supply a strong password.');
    const user = { _id: newId(), email, full_name: name, role, account_status: 'ACTIVE', password_hash: await hashPassword(req.body.password), created_at: new Date().toISOString() };
    try {
      await manageAdmins(req, async opts => {
        await collection('admin_users').insertOne(user, opts);
        await g.audit({ role: 'admin', id: req.admin.id }, 'admin.create', user._id, { new_value: adminView(user) }, opts);
      });
    } catch (error) { if (error.code === 11000) throw new InputError('An admin with this email already exists.', 409); throw error; }
    res.status(201).json({ user: adminView(user) });
  }));
  const updateAdmin = (req, deactivate) => manageAdmins(req, async opts => {
    if (req.params.id === req.admin.id) throw new InputError('You cannot deactivate yourself or change your own role.', 409);
    const user = await collection('admin_users').findOne({ _id: req.params.id }, opts);
    if (!user) throw new InputError('Admin not found.', 404);
    const role = deactivate ? adminRole(user) : req.body?.role;
    if (!deactivate && !ADMIN_ROLES.includes(role)) throw new InputError('Invalid admin role.');
    if (user.account_status === 'ACTIVE' && adminRole(user) === 'SUPER_ADMIN' && (deactivate || role !== 'SUPER_ADMIN')) {
      const count = await collection('admin_users').countDocuments({ account_status: 'ACTIVE', $or: [{ role: 'SUPER_ADMIN' }, { role: { $exists: false } }] }, opts);
      if (count <= 1) throw new InputError('At least one active Super Admin is required.', 409);
    }
    const patch = deactivate ? { account_status: 'INACTIVE' } : { role };
    await collection('admin_users').updateOne({ _id: user._id }, { $set: patch }, opts);
    if (deactivate) await collection('admin_sessions').deleteMany({ admin_id: user._id }, opts);
    const changed = { ...user, ...patch };
    await g.audit({ role: 'admin', id: req.admin.id }, deactivate ? 'admin.deactivate' : 'admin.role', user._id,
      { previous_value: Object.fromEntries(Object.keys(patch).map(key => [key, key === 'role' ? adminRole(user) : user[key] ?? null])), new_value: patch }, opts);
    return adminView(changed);
  });
  r.post('/admin/users/:id/deactivate', adminAuth, requireRole('SUPER_ADMIN'), route(async (req, res) => res.json({ user: await updateAdmin(req, true) })));
  r.put('/admin/users/:id/role', adminAuth, requireRole('SUPER_ADMIN'), route(async (req, res) => res.json({ user: await updateAdmin(req, false) })));
  r.get('/company/approval', requireCompanyAuth, route(async (req, res) => {
    const c = await collection('companies').findOne({ _id: req.session.company_id });
    const history = await collection('approval_history').find({ company_id: c._id }).sort({ created_at: -1 }).limit(100).toArray();
    res.json({ approvalStatus: c.approval_status || 'PENDING_APPROVAL', reason: c.approval_reason || '', history });
  }));
  r.post('/company/approval/resubmit', requireCompanyAuth, route(async (req, res) => { const reason = field(req.body?.reason, 'Resubmission explanation', 2, 2000); res.json(await g.changeApproval(req.session.company_id, 'PENDING_APPROVAL', { role: 'company', id: req.session.account_id }, reason, { reapply: req.body?.reapply === true })); }));
  r.put('/company/registration', requireCompanyAuth, route(async(req,res)=>{
    const result=await g.transaction(async opts=>{
      const c=await collection('companies').findOne({_id:req.session.company_id},opts);if(!c)throw new InputError('Company not found.',404);
      if(c.approval_status==='SUSPENDED')throw new InputError('Suspended applications require admin review.',403);
      const map={companyName:'company_name',industry:'industry',industryOther:'industry_other',companySize:'company_size',description:'description',website:'website',linkedin:'linkedin',designation:'designation',address1:'address1',address2:'address2',country:'country',countryCode:'country_code',state:'state',city:'city',postal:'postal',contactName:'contact_name',phone:'phone_e164',pan:'pan',msme:'msme'};
      const body=Object.fromEntries(Object.entries(map).map(([key,col])=>[key,Object.hasOwn(req.body||{},key)?req.body[key]:c[col]]));
      const location=validateCompanyProfile(body,c.email);const metadata=registrationV2({...body,termsAccepted:true,privacyAccepted:true,termsVersion:POLICIES.terms,privacyVersion:POLICIES.privacy});
      const values={...location,...metadata};const major=['companyName','address1','address2','country','countryCode','state','city','postal','contactName','designation'].some(key=>(values[key]||'')!==(c[map[key]]||''));
      const patch=Object.fromEntries(Object.entries(map).map(([key,col])=>[col,values[key]??null]));patch.duplicate_name_key=values.companyName.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
      if(major&&c.approval_status==='APPROVED'){
        patch.approval_status='PENDING_APPROVAL';await g.holdCompany(c._id,new Date().toISOString(),opts);await collection('approval_history').insertOne({_id:newId(),company_id:c._id,actor_id:req.session.account_id,actor_role:'company',previous_status:'APPROVED',new_status:'PENDING_APPROVAL',reason:'Major identity change',created_at:new Date().toISOString()},opts);await g.admins('IDENTITY_REAPPROVAL',`${c._id}:${new Date().toISOString()}`,'Company identity changed; review required.',opts,`/admin/companies/${c._id}`);
      }
      await collection('companies').updateOne({_id:c._id},{$set:patch},opts);await g.audit({role:'company',id:req.session.account_id},'company.registration.update',c._id,{major,previous_value:Object.fromEntries(Object.keys(patch).map(key=>[key,c[key]??null])),new_value:patch},opts);return {updated:true,requiresReapproval:major&&c.approval_status==='APPROVED'};
    });res.json(result);
  }));
  r.get('/admin/companies', adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => {
    const filter = {}; if (req.query.status) filter.approval_status = String(req.query.status);
    if (req.query.search) filter.$or = ['company_name', 'email'].map(k => ({ [k]: { $regex: String(req.query.search).slice(0,100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }));
    const companies = await collection('companies').find(filter, { projection: { policy_acceptance: 0 } }).sort({ created_at: -1 }).limit(100).toArray(); res.json({ companies });
  }));
  r.get('/admin/companies/:id', adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => {
    const company = await collection('companies').findOne({ _id: req.params.id }); if (!company) throw new InputError('Company not found.', 404);
    const possibleDuplicates = await collection('companies').find({ duplicate_name_key: company.duplicate_name_key ?? '', _id: { $ne: company._id } }, { projection: { _id: 1, company_name: 1 } }).limit(20).toArray();
    const history = await collection('approval_history').find({ company_id: company._id }).sort({ created_at: -1 }).toArray();const logo=await collection('company_logos').findOne({_id:company._id},{projection:{_id:1}}); res.json({ company, possibleDuplicates, history,logoUrl:logo?`/api/admin/companies/${company._id}/logo`:null });
  }));
  r.get('/admin/companies/:id/logo',adminAuth,requireRole('OSF_ADMIN', 'SUPER_ADMIN'),route(async(req,res)=>{const logo=await collection('company_logos').findOne({_id:req.params.id});if(!logo)throw new InputError('Logo not found.',404);res.set('Cache-Control','private, no-store').type(logo.mime).send(Buffer.from(logo.bytes.buffer));}));
  r.post('/admin/companies/:id/approval', adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => {
    const to = req.body?.status; if (!['UNDER_REVIEW', 'MORE_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(to)) throw new InputError('Invalid approval status.');
    res.json(await g.changeApproval(req.params.id, to, { role: 'admin', id: req.admin.id }, req.body?.reason ? field(req.body.reason, 'Reason', 2, 2000) : ''));
  }));
  r.post('/admin/companies/:id/challenges/:challengeId/resume', adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req,res)=>{
    const reason=field(req.body?.reason,'Resume reason',2,2000);
    const c=await g.transaction(async opts=>{
      const company=await collection('companies').findOneAndUpdate({_id:req.params.id,approval_status:'APPROVED'},{$inc:{operation_revision:1}},{...opts,returnDocument:'after'});if(!company)throw new InputError('Reinstate the company first.',409);
      const ch=await collection('challenges').findOne({_id:req.params.challengeId,company_id:company._id,status:'SUSPENDED'},opts);if(!ch||!['PUBLISHED','PAUSED'].includes(ch.suspended_from))throw new InputError('Only company-suspended active challenges can resume.',409);
      const duration=Date.now()-Date.parse(ch.suspended_at);const shifted=d=>new Date(Date.parse(d)+duration).toISOString();
      await collection('challenges').updateOne({_id:ch._id},{$set:{status:ch.suspended_from,overall_deadline:shifted(ch.overall_deadline),application_closes_at:shifted(ch.application_closes_at),updated_at:new Date().toISOString()},$unset:{suspended_at:'',suspended_from:''}},opts);
      for(const a of await collection('applications').find({challenge_id:ch._id,status:{$in:['PENDING','ACCEPTED','IN_PROGRESS','SUBMITTED']}},opts).toArray()){
        // Only time that overlaps an active task is restored; pre-suspension expired tasks stay expired.
        if(a.individual_deadline&&Date.parse(a.individual_deadline)>Date.parse(ch.suspended_at))await collection('applications').updateOne({_id:a._id},{$set:{individual_deadline:shifted(a.individual_deadline)}},opts);
        await g.notify('student',a.student_id,'CHALLENGE_RESUMED',`${ch._id}:${ch.suspended_at}`,'Challenge resumed. Active task deadlines were extended by the suspension duration.',`/student/applications/${a._id}`,opts);
      }
      await g.audit({role:'admin',id:req.admin.id},'challenge.resume',ch._id,{reason,previous_value:{status:ch.status,overall_deadline:ch.overall_deadline,application_closes_at:ch.application_closes_at},new_value:{status:ch.suspended_from,overall_deadline:shifted(ch.overall_deadline),application_closes_at:shifted(ch.application_closes_at)}},opts);return {id:ch._id,status:ch.suspended_from};
    });res.json({challenge:c});
  }));
  r.get('/admin/students', adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (_req, res) => { res.json({ students: await collection('student_users').find({}, { projection: { _id: 1, email: 1, account_status: 1, created_at: 1 } }).limit(100).toArray() }); }));
  r.post('/admin/students/:id/status', adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => {
    if (!['ACTIVE', 'SUSPENDED'].includes(req.body?.status)) throw new InputError('Invalid account status.');
    const reason = field(req.body.reason, 'Reason', 2, 2000);
    await g.transaction(async opts => {
      const student = await collection('student_users').findOne({ _id: req.params.id }, opts);
      if (!student) throw new InputError('Student not found.', 404);
      const hit = await collection('student_users').updateOne({ _id: req.params.id }, { $set: { account_status: req.body.status } }, opts); if (!hit.matchedCount) throw new InputError('Student not found.', 404);
      await collection('student_sessions').deleteMany({ student_user_id: req.params.id }, opts);
      await g.audit({ role: 'admin', id: req.admin.id }, 'student.status', req.params.id, { status: req.body.status, reason, previous_value: { account_status: student.account_status ?? null }, new_value: { account_status: req.body.status } }, opts);
    }); res.json({ updated: true });
  }));
  const auditFilter=req=>{
    const filter={...dateFilter(req.query,'created_at')};
    if(req.query.action)filter.action=String(req.query.action).slice(0,120);
    if(req.query.actor){const actor=String(req.query.actor).slice(0,128);filter.$or=[{actor_id:actor},{actor_role:actor}];}
    if(req.query.search){const term=String(req.query.search).slice(0,100).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');filter.$and=[...(filter.$and||[]),{$or:['action','actor_id','actor_role','resource_id','reason'].map(k=>({[k]:{$regex:term,$options:'i'}}))}];}
    if(req.query.before){try{const [at,id]=JSON.parse(Buffer.from(String(req.query.before),'base64url').toString());if(typeof at!=='string'||!Number.isFinite(Date.parse(at))||typeof id!=='string')throw Error();filter.$and=[...(filter.$and||[]),{$or:[{created_at:{$lt:at}},{created_at:at,_id:{$gt:id}}]}];}catch{throw new InputError('Invalid audit cursor.');}}
    return filter;
  };
  r.get('/admin/audit-logs', adminAuth, route(async (req,res)=>{
    const limit=Number(req.query.limit??50);if(!Number.isInteger(limit)||limit<1||limit>100)throw new InputError('Audit page size must be 1 to 100.');
    const filter=auditFilter(req),rows=await collection('audit_logs').find(filter).sort({created_at:-1,_id:1}).limit(limit+1).toArray(),more=rows.length>limit;if(more)rows.pop();
    const last=rows.at(-1);res.json({entries:rows,nextCursor:more?Buffer.from(JSON.stringify([last.created_at,last._id])).toString('base64url'):null,limit});
  }));
  r.get('/admin/audit-logs/export.csv', adminAuth, requireRole('SUPER_ADMIN'), route(async(req,res)=>{
    delete req.query.before;const rows=await collection('audit_logs').find(auditFilter(req)).sort({created_at:-1,_id:1}).toArray();
    const columns=['Time','Actor role','Actor ID','Action','Resource ID','Previous value','New value'];
    const csv=[columns,...rows.map(e=>[e.created_at,e.actor_role,e.actor_id,e.action,e.resource_id,JSON.stringify(e.previous_value??''),JSON.stringify(e.new_value??'')])].map(row=>row.map(csvCell).join(',')).join('\r\n');
    res.set('Cache-Control','private, no-store').set('Content-Disposition','attachment; filename="audit-log.csv"').type('text/csv').send(csv);
  }));
  // Other modules attach role-scoped routes using exactly these guards.
  return { router: r, adminAuth, studentAuth: requireStudentAuth };
}
