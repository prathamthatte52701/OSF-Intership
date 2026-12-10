import { cookieValue, newId, newSecret, newOtp, hashOtp, otpMatches, sha256, verifyLoginPassword } from './security.js';
import { COOKIE_NAMES, sessionCookie, sessionPolicy } from './sessions.js';
import { InputError } from './validation.js';
import { failedLoginLimiter, sendTooMany } from './rateLimits.js';

// Password sign-in for OSF staff accounts (admin_users), with the optional email OTP step. The Admin Panel and
// the support panel are separate realms: their own cookie and session collection, and each accepts only its own
// roles. Everything else - hashing, lockout, OTP challenges, session length - is the same code for both.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createAccountAuth({ conn, governance: g, sendCode, realm, sessions, allows, refusal }) {
  const collection = name => conn.db.collection(name);
  const sessionDoc = (req, adminId, token, expires) => ({ _id: newId(), admin_id: adminId, token_hash: sha256(token), expires_at: expires,
    expires_at_date: new Date(expires), created_at: new Date().toISOString(), user_agent: (req.get('user-agent') || '').slice(0, 300) });
  const denied = () => new InputError(refusal, 403);

  async function resolve(req) {
    const token = cookieValue(req, COOKIE_NAMES[realm]);
    const session = token && await collection(sessions).findOne({ token_hash: sha256(token), expires_at: { $gt: Date.now() } });
    const user = session && await collection('admin_users').findOne({ _id: session.admin_id, account_status: 'ACTIVE' });
    return { token, session, user };
  }

  const login = route(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    sessionPolicy(realm, req.body?.rememberMe ?? false);
    // One lockout per account for both sign-in pages, so the second page is not a second set of guesses.
    const key = `admin:${email}`;
    const wait = failedLoginLimiter.blockedFor(req, key); if (wait) return sendTooMany(res, wait);
    const user = await collection('admin_users').findOne({ email, account_status: 'ACTIVE' });
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const verified = await verifyLoginPassword(user?.password_hash, password).catch(() => false);
    if (!user?.password_hash || !password || !verified) { failedLoginLimiter.fail(req, key); throw new InputError('Email or password is incorrect.', 401); }
    failedLoginLimiter.reset(req, key);
    // Checked only after the password, so it tells a guesser nothing about which accounts exist.
    if (!allows(user)) throw denied();
    if (user.two_factor_enabled === true) {
      const code = newOtp(), pending = newSecret(), expires = Date.now() + 5 * 60 * 1000;
      await collection('admin_login_challenges').insertOne({ _id: newId(), token_hash: sha256(pending), admin_id: user._id, otp_hash: hashOtp(code).toString('hex'), expires_at: expires, expires_at_date: new Date(expires), remember_me: req.body?.rememberMe === true, created_at: new Date().toISOString() });
      try { await sendCode({ to: user.email, otp: code }); } catch { await collection('admin_login_challenges').deleteOne({ token_hash: sha256(pending) }); throw new InputError('The sign-in code could not be sent. Try again later.', 503); }
      return res.json({ twoFactorRequired: true, pendingToken: pending, expiresAt: new Date(expires).toISOString() });
    }
    const token = newSecret(); const expires = Date.now() + sessionPolicy(realm).seconds * 1000;
    await g.transaction(async opts => {
      // The role is part of the match so a concurrent role change cannot hand out a session for the old role.
      const current = await collection('admin_users').updateOne({ _id: user._id, password_hash: user.password_hash, account_status: 'ACTIVE', role: user.role ?? null }, { $inc: { login_revision: 1 } }, opts);
      if (!current.matchedCount) throw new InputError('Credentials changed. Sign in again.', 401);
      await collection(sessions).insertOne(sessionDoc(req, user._id, token, expires), opts);
    });
    res.setHeader('Set-Cookie', sessionCookie(realm, token)); res.json({ authenticated: true, expiresAt: new Date(expires).toISOString() });
  });

  const verifyTwoFactor = route(async (req, res) => {
    const pending = String(req.body?.pendingToken || ''), code = String(req.body?.code || '');
    const challenge = pending.length <= 128 && await collection('admin_login_challenges').findOne({ token_hash: sha256(pending), expires_at: { $gt: Date.now() } });
    const key = `admin-2fa:${challenge?.admin_id || sha256(pending)}`;
    const wait = failedLoginLimiter.blockedFor(req, key); if (wait) return sendTooMany(res, wait);
    if (!challenge || !/^[0-9]{6}$/.test(code) || !otpMatches(code, challenge.otp_hash)) { failedLoginLimiter.fail(req, key); throw new InputError('The sign-in code is incorrect or expired.', 401); }
    failedLoginLimiter.reset(req, key);
    const token = newSecret(), expires = Date.now() + sessionPolicy(realm, challenge.remember_me).seconds * 1000;
    await g.transaction(async opts => {
      // A write, not a read: a concurrent role change or deactivation then conflicts and this retries against it.
      const user = await collection('admin_users').findOneAndUpdate({ _id: challenge.admin_id, account_status: 'ACTIVE', two_factor_enabled: true }, { $inc: { login_revision: 1 } }, { ...opts, returnDocument: 'after' });
      if (!user) throw new InputError('Credentials changed. Sign in again.', 401);
      // Both sign-in pages store challenges in one collection, so the role is checked here as well.
      if (!allows(user)) throw denied();
      const used = await collection('admin_login_challenges').deleteOne({ _id: challenge._id, expires_at: { $gt: Date.now() } }, opts);
      if (!used.deletedCount) throw new InputError('The sign-in code was already used.', 401);
      await collection(sessions).insertOne(sessionDoc(req, user._id, token, expires), opts);
    });
    res.setHeader('Set-Cookie', sessionCookie(realm, token)); res.json({ authenticated: true, expiresAt: new Date(expires).toISOString() });
  });

  const logout = route(async (req, res) => {
    const token = cookieValue(req, COOKIE_NAMES[realm]);
    if (token) await collection(sessions).deleteOne({ token_hash: sha256(token) });
    res.setHeader('Set-Cookie', sessionCookie(realm, '', false, true)); res.json({ loggedOut: true });
  });

  return { resolve, login, verifyTwoFactor, logout };
}
