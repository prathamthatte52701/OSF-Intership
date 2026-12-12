import './env.js';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { failedLoginLimiter, createGeneralLimiter, loginBlockedMessage, sendTooMany } from './rateLimits.js';
import { randomBytes } from 'node:crypto';
import { createRepositories } from './repositories/index.js';
import { createPlatformRouter, requireStudent } from './platform.js';
import { createGovernanceRouter } from './governance.js';
import { createWorkflowRepo } from './repositories/mongo/workflow.js';
import { createWorkflowRouter } from './workflow.js';
import { createConsentRouter } from './consent.js';
import { createNotificationRouter, sweepReminders } from './notifications.js';
import { createAnalyticsRouter } from './analytics.js';
import { createCompanyRecoveryRouter } from './companyRecovery.js';
import { validLogo, createLogoUploadRouter } from './logos.js';
import { protectOrigin, sessionCookie, sessionPolicy } from './sessions.js';
import { sendOtpEmail, sendAdminOtpEmail, sendPasswordChangedEmail, sendSetupEmail, mailConfigured } from './mail.js';
import { hashOtp, hashPassword, newId, newOtp, newSecret, newUserId, otpMatches, sha256, validatePassword, verifyPassword, verifyLoginPassword, cookieValue } from './security.js';
import { InputError, validateCompanyProfile, validateRegistration } from './validation.js';
import { registrationV2, INDUSTRIES, COMPANY_SIZES, POLICIES } from './registration.js';
import { errorResponses, sessionErrorOptions } from './errors.js';
import { createAdminControlsRouter } from './adminControls.js';
import { createOsfEvaluationRouter } from './osfEvaluation.js';
import { createCrossQuestionRouter } from './crossQuestions.js';
import { createShortlistRouter } from './shortlist.js';
import { createCompanyStageRouter } from './companyStage.js';
import { createContactRequestRouter } from './contactRequests.js';
import { createSupportRouter, supportReadOnly } from './support.js';

// MongoDB is the only database (MONGODB_URI). See server/README.md and repositories/index.js.
const { conn, auth, challenges, student, applications, assessments, governance } = await createRepositories();
const app = express();
const port = Number(process.env.PORT || 5000);
const otpLifeMs = 5 * 60 * 1000;
const resendCooldownMs = 60 * 1000;
const resendWindowMs = 60 * 60 * 1000;
const maxResends = 5;
const maxAttempts = 5;
const sessionLifeMs = 12 * 60 * 60 * 1000;
const setupLifeMs = 30 * 60 * 1000;
const cookieName = 'osf_session';

if (!process.env.OTP_HMAC_SECRET) {
  if (process.env.NODE_ENV === 'production') throw new Error('Set OTP_HMAC_SECRET to a random value of at least 32 characters.');
  process.env.OTP_HMAC_SECRET = randomBytes(32).toString('hex');
  console.warn('OTP_HMAC_SECRET is not set; using a temporary local-only secret.');
} else if (process.env.OTP_HMAC_SECRET.length < 32) {
  throw new Error('Set OTP_HMAC_SECRET to a random value of at least 32 characters.');
}

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
app.use(errorResponses);
app.use(express.json({ limit: '32kb' }));
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY);
  if (!Number.isInteger(hops) || hops < 0) throw new Error('TRUST_PROXY must be a non-negative integer (number of proxy hops).');
  app.set('trust proxy', hops);
}
app.use('/api/', createGeneralLimiter(conn.db));
app.use('/api/', protectOrigin);
// The read-only lock comes before every router: nothing under /api/support can be written to.
app.use('/api/support', supportReadOnly);
app.use('/api',createLogoUploadRouter(conn));
const passwordSetupIpLimiter = rateLimit({
  windowMs: resendWindowMs, limit: maxResends, standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: 'If the account is eligible, a setup link will be sent. Please wait before trying again.' }),
});
const passwordSetupIpCooldown = rateLimit({
  windowMs: resendCooldownMs, limit: 1, standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: 'If the account is eligible, a setup link will be sent. Please wait before trying again.' }),
});

const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const now = () => Date.now();
const isoNow = () => new Date().toISOString();
const config = { appOrigin: (process.env.APP_ORIGIN || 'http://localhost:3000').replace(/\/$/, '') };
const cookieOptions = `HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifeMs / 1000}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

function readCookie(req, name) {
  return cookieValue(req, name);
}

async function sessionFor(req) {
  const token = readCookie(req, cookieName);
  if (!token) return null;
  return auth.findSession(sha256(token));
}

async function requireAuth(req, res, next) {
  const session = await sessionFor(req);
  if (!session || session.expires_at <= now()) {
    if (session) await auth.deleteSession(session.token_hash);
    res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
    return res.status(401).json({ error: 'Sign in to continue.', ...sessionErrorOptions(req, 'company') });
  }
  req.session = session;
  next();
}
const requireApproved = asyncRoute(async (req, res, next) => {
  await requireAuth(req, res, () => {
    Promise.resolve().then(async()=>{
      const c = await conn.db.collection('companies').findOne({ _id: req.session.company_id });
      if (c?.approval_status !== 'APPROVED') {
        const state = c?.approval_status || 'UNKNOWN';
        throw new InputError(`Company approval is required for operational access. Current state: ${state}.`, 403, {
          code: 'COMPANY_NOT_APPROVED', next: `Open the approval status page to see what is needed for ${state}.`,
        });
      }
      next();
    }).catch(next);
  });
});

function setupUrl(token) { return `${config.appOrigin}/set-password?token=${encodeURIComponent(token)}`; }

async function prepareSetupEmail(companyId, { enforceLimits = true } = {}) {
  const token = newSecret(32);
  const current = now();
  const record = await auth.getSetupCandidate(companyId);
  if (!record) return null;
  let update = { tokenHash: sha256(token), expiresAt: current + setupLifeMs, sentAt: current };
  if (enforceLimits) {
    if (current - record.setup_last_sent_at < resendCooldownMs) return { limited: true };
    const resetWindow = current - record.setup_resend_window_started_at >= resendWindowMs;
    const count = resetWindow ? 0 : record.setup_resend_count;
    if (count >= maxResends) return { limited: true };
    update = { ...update, count: count + 1, windowStart: resetWindow ? current : record.setup_resend_window_started_at };
  }
  // Optimistic write: a concurrent request that already issued a link makes this one a no-op "limited".
  if (!await auth.updateSetupToken(record.id, record.setup_last_sent_at, update)) return { limited: true };
  return { record, token };
}

async function sendSetupFor(companyId) {
  const prepared = await prepareSetupEmail(companyId);
  if (!prepared || prepared.limited) throw new InputError('Password setup email is not available yet. Wait before requesting another email.', 429);
  const { record, token } = prepared;
  await sendSetupEmail({ to: record.email, contactName: record.contact_name, companyName: record.company_name, userId: record.user_id, setupUrl: setupUrl(token) });
}

app.get('/api/health', (_req, res) => res.json({ ok: true, emailConfigured: Boolean(process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD) }));
app.get('/api/registration-options', (_req, res) => res.json({ industries: INDUSTRIES, companySizes: COMPANY_SIZES, policies: POLICIES, policyContent: '/api/policies', countries: [{ code: 'IN', name: 'India', callingCode: '+91' }] }));
app.get('/api/policies', asyncRoute(async (_req, res) => {
  const { readFile } = await import('node:fs/promises');
  res.json({ versions: POLICIES, content: await readFile(new URL('../docs/POLICIES.md', import.meta.url), 'utf8') });
}));

app.post('/api/registrations', asyncRoute(async (req, res) => {
  const data = { ...validateRegistration(req.body), ...registrationV2(req.body) };
  if (await auth.emailExists(data.email)) throw new InputError('This email already has a registration. Try signing in or request a new verification email.', 409);
  const id = newId(); const otp = newOtp(); const sentAt = now();
  await auth.createRegistration(data, id, isoNow(), { hash: hashOtp(otp).toString('hex'), expiresAt: sentAt + otpLifeMs, sentAt });
  let emailDelivery = 'sent';
  try { await sendOtpEmail({ to: data.email, contactName: data.contactName, companyName: data.companyName, otp }); }
  catch { emailDelivery = 'failed'; }
  res.status(201).json({ registrationId: id, emailDelivery, message: emailDelivery === 'sent' ? 'Verification code sent.' : 'Registration saved, but the verification email could not be sent. You can retry shortly.' });
}));

app.post('/api/registrations/:id/resend-otp', asyncRoute(async (req, res) => {
  const id = req.params.id;
  const record = await auth.getOtpRecord(id);
  if (!record || record.status !== 'PENDING') throw new InputError('Registration is unavailable for verification.', 404);
  const current = now();
  if (current - record.last_sent_at < resendCooldownMs) throw new InputError('Wait before requesting another code.', 429);
  const resetWindow = current - record.resend_window_started_at >= resendWindowMs;
  const start = resetWindow ? current : record.resend_window_started_at;
  const count = resetWindow ? 1 : record.resend_count + 1;
  if (count > maxResends) throw new InputError('The resend limit has been reached. Try again later.', 429);
  const otp = newOtp();
  await auth.replaceOtp(id, { hash: hashOtp(otp).toString('hex'), expiresAt: current + otpLifeMs, count, windowStart: start, sentAt: current });
  try { await sendOtpEmail({ to: record.email, contactName: record.contact_name, companyName: record.company_name, otp }); }
  catch { return res.status(502).json({ error: 'A new code was prepared, but email delivery failed. Retry after the cooldown.' }); }
  res.json({ emailDelivery: 'sent', message: 'A new verification code was sent.' });
}));

app.post('/api/registrations/:id/verify-email', asyncRoute(async (req, res) => {
  const { otp } = req.body || {};
  if (typeof otp !== 'string' || !/^\d{6}$/.test(otp)) throw new InputError('Enter the six-digit verification code.');
  const challenge = await auth.getOtpRecord(req.params.id);
  if (!challenge || challenge.status !== 'PENDING') throw new InputError('Registration is unavailable or already verified.', 409);
  if (challenge.expires_at <= now()) throw new InputError('This code expired. Request another code.', 410);
  if (challenge.attempts >= maxAttempts) throw new InputError('Too many incorrect attempts. Request a new code.', 429);
  if (!otpMatches(otp, challenge.otp_hash)) {
    await auth.bumpOtpAttempts(challenge.id, maxAttempts);
    throw new InputError('That verification code is incorrect.', 400);
  }
  const userId = newUserId(); const setupToken = newSecret(32); const verifiedAt = isoNow();
  const done = await auth.completeVerification({ companyId: challenge.id, verifiedAt, userRowId: newId(), userId, setupTokenHash: sha256(setupToken), verifiedTime: now(), setupLifeMs });
  if (!done) throw new InputError('Registration is unavailable or already verified.', 409);
  await governance.admins('COMPANY_VERIFIED', challenge.id, 'A verified company application needs review.');
  let emailDelivery = 'sent';
  try { await sendSetupEmail({ to: challenge.email, contactName: challenge.contact_name, companyName: challenge.company_name, userId, setupUrl: setupUrl(setupToken) }); }
  catch { emailDelivery = 'failed'; }
  res.json({ verified: true, userId, emailDelivery, message: emailDelivery === 'sent' ? 'Email verified. Check your email to set a password.' : 'Email verified. The password setup email could not be sent; retry delivery.' });
}));

app.post('/api/registrations/:id/resend-setup', passwordSetupIpLimiter, passwordSetupIpCooldown, asyncRoute(async (req, res) => {
  if (!await auth.hasPendingSetupUser(req.params.id)) throw new InputError('Password setup is unavailable for this registration.', 409);
  try { await sendSetupFor(req.params.id); }
  catch (error) { if (error instanceof InputError) throw error; return res.status(502).json({ error: 'Password setup email could not be sent. Try again later.' }); }
  res.json({ emailDelivery: 'sent', message: 'A new password setup link was sent.' });
}));

const genericSetupResponse = { message: 'If the account is eligible, a setup link will be sent. If it does not arrive, you can try again after 60 seconds.' };
app.post('/api/auth/resend-password-setup', passwordSetupIpLimiter, passwordSetupIpCooldown, asyncRoute(async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
  // Lookups, quotas and delivery errors intentionally share the same public response.
  const companyId = email ? await auth.findSetupEligibleCompanyIdByEmail(email) : null;
  if (companyId) {
    const prepared = await prepareSetupEmail(companyId);
    if (prepared?.record && !prepared.limited) {
      try {
        await sendSetupEmail({ to: prepared.record.email, contactName: prepared.record.contact_name, companyName: prepared.record.company_name, userId: prepared.record.user_id, setupUrl: setupUrl(prepared.token) });
      } catch {
        console.warn('Password setup email delivery failed.');
      }
    }
  }
  res.json(genericSetupResponse);
}));

app.post('/api/auth/setup-password', asyncRoute(async (req, res) => {
  const { token, password, confirmation } = req.body || {};
  if (typeof token !== 'string' || token.length < 30) throw new InputError('This password setup link is invalid or expired.', 410);
  if (!validatePassword(password)) throw new InputError('Use at least 12 characters with uppercase, lowercase, a number and a special character.');
  if (password !== confirmation) throw new InputError('The password confirmation does not match.');
  const user = await auth.findUserBySetupToken(sha256(token), now());
  if (!user) throw new InputError('This password setup link is invalid or expired.', 410);
  const hash = await hashPassword(password);
  if (!await auth.completePasswordSetup(user.id, sha256(token), now(), hash, isoNow())) throw new InputError('This password setup link has already been used.', 410);
  res.json({ setup: true, userId: user.user_id });
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const wait = failedLoginLimiter.blockedFor(req, userId);
  if (wait) return sendTooMany(res, wait, loginBlockedMessage);
  const user = await auth.findUserByUserId(userId);
  const eligible = Boolean(user?.password_hash && user.email_verified === 1 && user.password_setup_status === 'COMPLETED');
  const verified = await verifyLoginPassword(eligible ? user.password_hash : null, password).catch(error => {
    console.warn(`Company login: password verification threw (${error?.code || error?.name || 'Error'}).`);
    return false;
  });
  const valid = eligible && Boolean(password) && verified;
  if (!valid) { failedLoginLimiter.fail(req, userId); throw new InputError('The User ID or password is incorrect.', 401); }
  failedLoginLimiter.reset(req, userId);
  const remember = req.body?.rememberMe ?? false; const policy = sessionPolicy('company', remember);
  const token = newSecret(32); const expiresAt = now() + policy.seconds * 1000;
  if(!await auth.createSession({tokenHash:sha256(token),userRowId:user.id,expiresAt,createdAt:isoNow(),passwordHash:user.password_hash}))throw new InputError('Credentials changed. Sign in again.',401);
  res.setHeader('Set-Cookie', sessionCookie('company', token, remember));
  res.json({ authenticated: true, userId: user.user_id, expiresAt: new Date(expiresAt).toISOString() });
}));

app.get('/api/auth/session', requireAuth, (req, res) => res.json({ authenticated: true, userId: req.session.user_id }));

app.post('/api/auth/logout', asyncRoute(async (req, res) => {
  const token = readCookie(req, cookieName);
  if (token) await auth.deleteSession(sha256(token));
  res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
  res.json({ loggedOut: true });
}));
app.post('/api/auth/logout-all', requireAuth, asyncRoute(async (req, res) => {
  await conn.db.collection('sessions').deleteMany({ user_id: req.session.account_id });
  res.setHeader('Set-Cookie', sessionCookie('company', '', false, true)); res.json({ loggedOut: true });
}));

app.get('/api/company/profile', requireAuth, asyncRoute(async (req, res) => {
  const company = await auth.getProfile(req.session.company_id, req.session.account_id);
  if (!company) return res.status(404).json({ error: 'Company profile not found.' });
  res.json({ company });
}));

app.put('/api/company/logo', requireAuth, express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '2mb' }), asyncRoute(async (req, res) => {
  const b = req.body; const mime = req.get('content-type')?.split(';')[0];
  const match = validLogo(b,mime);
  if (!match) throw new InputError('Upload a PNG, JPEG or WebP logo of at most 2 MB.');
  await conn.db.collection('company_logos').updateOne({ _id: req.session.company_id }, { $set: { bytes: b, mime, updated_at: isoNow() } }, { upsert: true });
  res.json({ logoUrl: '/api/company/logo' });
}));
app.get('/api/company/logo', requireAuth, asyncRoute(async (req, res) => {
  const logo = await conn.db.collection('company_logos').findOne({ _id: req.session.company_id });
  if (!logo) throw new InputError('Logo not found.', 404);
  res.set('Cache-Control', 'private, no-store').type(logo.mime).send(Buffer.from(logo.bytes.buffer));
}));

app.post('/api/company/profile', requireAuth, asyncRoute(async (req, res) => {
  const existing = await auth.getCompanyLocation(req.session.company_id);
  if (!existing) throw new InputError('Company profile not found.', 404);
  if (existing.country_code !== 'IN' || existing.country !== 'India') {
    throw new InputError('This legacy profile is read-only until its India location details are reviewed.', 409);
  }
  const data = validateCompanyProfile(req.body, existing.email);
  await governance.transaction(async opts => {
    const c=await conn.db.collection('companies').findOne({_id:req.session.company_id},opts);
    if(c.approval_status==='SUSPENDED')throw new InputError('Suspended applications require admin review.',403);
    const major=[['companyName','company_name'],['address1','address1'],['address2','address2'],['state','state'],['city','city'],['postal','postal'],['contactName','contact_name']].some(([a,b])=>(data[a]||'')!==(c[b]||''));
    // Touch company to serialize profile changes against approval/suspension.
    await conn.db.collection('companies').updateOne({ _id: c._id }, { $set: { company_name: data.companyName, address1: data.address1, address2: data.address2, state: data.state, city: data.city, postal: data.postal, contact_name: data.contactName, phone_e164: data.phone, pan: data.pan, msme: data.msme, duplicate_name_key: data.companyName.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), ...(major && c.approval_status === 'APPROVED' ? { approval_status: 'PENDING_APPROVAL' } : {}) } }, opts);
    if (major && c.approval_status === 'APPROVED') {
      await governance.holdCompany(c._id,isoNow(),opts);
      await conn.db.collection('approval_history').insertOne({ _id: newId(), company_id: c._id, actor_id: req.session.account_id, actor_role: 'company', previous_status: 'APPROVED', new_status: 'PENDING_APPROVAL', reason: 'Major profile identity change', created_at: isoNow() }, opts);
      await governance.admins('PROFILE_REAPPROVAL', `${c._id}:${isoNow()}`, 'Company identity changed and requires review.', opts,`/admin/companies/${c._id}`);
    }
  });
  const company = await auth.getProfile(req.session.company_id, req.session.account_id);
  res.json({ company, message: 'Company profile updated.' });
}));

app.post('/api/auth/change-password', requireAuth, asyncRoute(async (req, res) => {
  const { currentPassword, newPassword, confirmation } = req.body || {};
  const user = await auth.getUserById(req.session.account_id);
  if (!user?.password_hash || !await verifyPassword(user.password_hash, currentPassword || '').catch(() => false)) throw new InputError('Current password is incorrect.', 400);
  if (!validatePassword(newPassword)) throw new InputError('Use at least 12 characters with uppercase, lowercase, a number and a special character.');
  if (newPassword === currentPassword) throw new InputError('Your new password must be different from the current password.');
  if (newPassword !== confirmation) throw new InputError('The password confirmation does not match.');
  const hash = await hashPassword(newPassword); const changedAt = isoNow();
  const replacement=newSecret();const expiresAt=now()+sessionLifeMs;
  await auth.setPassword(user.id,hash,changedAt,{tokenHash:sha256(replacement),expiresAt,expectedHash:user.password_hash});
  res.setHeader('Set-Cookie',sessionCookie('company',replacement));
  const company = await auth.getCompanyContact(req.session.company_id);
  let notification = 'sent';
  try { await sendPasswordChangedEmail({ to: company.email, contactName: company.contact_name, changedAt }); } catch { notification = 'failed'; }
  res.json({ changed: true, notification });
}));

const governanceRoutes = createGovernanceRouter({ conn, governance, requireCompanyAuth: requireAuth, requireStudentAuth: requireStudent(student), sendAdminOtp: sendAdminOtpEmail, mailReady: mailConfigured });
app.use('/api', governanceRoutes.router);
app.use('/api', createSupportRouter({ conn, governance, sendAdminOtp: sendAdminOtpEmail }).router);
app.use('/api', createAdminControlsRouter({ conn, governance, adminAuth: governanceRoutes.adminAuth }));
app.use('/api', createOsfEvaluationRouter({ conn, governance, adminAuth: governanceRoutes.adminAuth, studentAuth: requireStudent(student), student }));
app.use('/api', createShortlistRouter({ conn, governance, adminAuth: governanceRoutes.adminAuth }));
app.use('/api', createCompanyStageRouter({ conn, governance, adminAuth: governanceRoutes.adminAuth }));
app.use('/api', createCrossQuestionRouter({ conn, governance, adminAuth: governanceRoutes.adminAuth, studentAuth: requireStudent(student) }));
app.use('/api', createCompanyRecoveryRouter({conn,governance}));
// Contact requests stay open to a company in any approval state: a held or rejected company still needs support.
app.use('/api', createContactRequestRouter({ conn, governance, companyAuth: requireAuth, studentAuth: requireStudent(student) }));
const workflow = createWorkflowRepo(conn, governance);
const v2Context = { conn, governance, workflow, companyAuth: requireApproved, studentAuth: requireStudent(student), adminAuth: governanceRoutes.adminAuth };
app.use('/api', createConsentRouter(v2Context));
app.use('/api', createNotificationRouter({ ...v2Context, companyAuth: requireAuth }));
app.use('/api', createAnalyticsRouter(v2Context));
app.use('/api', createWorkflowRouter({ workflow, companyAuth: requireApproved, studentAuth: requireStudent(student), db: conn.db }));
// Existing upload/draft/submission handlers retain their validation and use V2 activity guards.
app.use('/api/student/applications/:id', requireStudent(student), asyncRoute(async (req, res, next) => {
  if (['GET','HEAD'].includes(req.method)) return next();
  const a = await applications.getForStudent(req.params.id, req.student.student_id);
  if (!a) throw new InputError('Application not found.',404);
  const c = await conn.db.collection('challenges').findOne({ _id:a.challenge_id });
  const owner = c && await conn.db.collection('companies').findOne({ _id:c.company_id });
  if (!c || c.status==='SUSPENDED' || owner?.approval_status!=='APPROVED') throw new InputError('Company activity is on hold; your work is preserved.',409);
  if (req.path.endsWith('/file') && req.method==='PUT') {
    const extension = String(req.get('x-file-name') || '').split('.').pop().toUpperCase().replace('JPEG','JPG');
    if (!c.allowed_submission_formats?.includes(extension)) throw new InputError('This file format is not allowed for this challenge.');
  }
  if (req.body && (req.body.githubUrl || req.body.deployedUrl) && !c.allowed_submission_formats?.includes('LINK')) throw new InputError('Links are not allowed for this challenge.');
  next();
}));
app.use('/api', createPlatformRouter({ student, challenges, applications, assessments, requireCompanyAuth: requireApproved }));

if (process.env.NODE_ENV !== 'test') {
  let reminding = false;
  const remind = async () => { if (reminding) return; reminding = true; try { await sweepReminders(conn, governance); } catch { console.warn('Deadline reminder sweep failed; next sweep retries.'); } finally { reminding = false; } };
  remind();
  const reminderSweep = setInterval(remind, 60_000); reminderSweep.unref();
  const assessmentExpirySweep = setInterval(() => {
    assessments.expireAttempts().catch(() => { /* The next sweep retries without changing attempt data. */ });
  }, 15_000);
  assessmentExpirySweep.unref();
}

app.use('/api', (_req, _res, next) => next(new InputError('Not found.', 404)));
app.use((error, req, res, _next) => {
  // Only InputError carries a message written for clients; everything else is logged here and kept generic.
  if (error instanceof InputError) return res.status(error.status).json({ ...error.details, error: error.message, code: error.code, next: error.next, fields: error.fields });
  let status = 500; let message = 'Something went wrong. Please try again.';
  if (error?.type === 'entity.too.large') { status = 413; message = 'The request is too large.'; }
  else if (error?.type?.startsWith('entity.') || error instanceof SyntaxError) { status = 400; message = 'The request could not be read.'; }
  else if (error?.code === 11000) { status = 409; message = 'This record already exists.'; }
  req.osfErrorKind = typeof error?.code === 'number' ? error.code : error?.name || 'Error';
  res.status(status).json({ error: message });
});

// Releases the MongoDB connection pool (tests, graceful shutdown).
export const closeDatabase = () => conn.close();
export { app };
if (process.env.NODE_ENV !== 'test') app.listen(port, () => console.log(`OSF API listening on port ${port}`));
