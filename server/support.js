import express from 'express';
import { createAccountAuth } from './accountAuth.js';
import { sessionErrorOptions } from './errors.js';
import { InputError } from './validation.js';
import { SUPPORT_ROLE } from './roles.js';
import { createSupportRequestRouter } from './supportRequests.js';
import { createSupportSearchRouter } from './supportSearch.js';
import { createSupportRecordRouter } from './supportRecords.js';
import { createSupportInvestigationRouter } from './supportInvestigation.js';

// Contact & Investigation Panel §2, §6, §7: a read-only namespace, enforced here and not by hiding buttons.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
// The only writes under /support: they create or end the investigator's own session and change no platform record.
const SESSION_WRITES = new Set(['/auth/login', '/auth/login/verify-2fa', '/auth/logout']);

// First half of the lock, mounted on the whole /api/support namespace ahead of every router, so a route added
// later cannot become writable by accident. Second half: every route below (and any added) is a GET.
export function supportReadOnly(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.method === 'POST' && SESSION_WRITES.has(req.path)) return next();
  next(new InputError('The support panel is read-only.', 403));
}

export function createSupportRouter({ conn, governance, sendAdminOtp }) {
  const r = express.Router();
  const auth = createAccountAuth({ conn, governance, sendCode: sendAdminOtp, realm: 'support', sessions: 'support_sessions',
    allows: user => user.role === SUPPORT_ROLE, refusal: 'This account does not have Support Investigator access.' });
  const supportAuth = route(async (req, _res, next) => {
    const { session, user } = await auth.resolve(req);
    if (!user) throw new InputError('Support sign-in required.', 401, sessionErrorOptions(req, 'support'));
    if (user.role !== SUPPORT_ROLE) throw new InputError('This account does not have Support Investigator access.', 403);
    req.support = { id: user._id, email: user.email, name: user.full_name || user.name || 'Support Investigator', role: user.role, sessionId: session._id };
    next();
  });
  r.use('/support', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  // §7: who opened which sensitive record. The actor comes from the session only. A read never fails because
  // this write did; the failure is logged for the operator instead.
  const recordView = async (req, view, recordType, recordId) => {
    try { await governance.audit({ role: 'support', id: req.support.id }, `support.view.${view}`, recordId, { record_type: recordType, record_id: recordId }); }
    catch (error) { console.warn(`Support access to ${recordType} ${recordId} could not be recorded (${error?.name || 'Error'}).`); }
  };
  r.post('/support/auth/login', auth.login);
  r.post('/support/auth/login/verify-2fa', auth.verifyTwoFactor);
  r.get('/support/auth/session', supportAuth, (req, res) => res.json({ authenticated: true, email: req.support.email, name: req.support.name, role: req.support.role }));
  r.post('/support/auth/logout', supportAuth, auth.logout);
  r.use(createSupportRequestRouter({ conn, supportAuth }));
  r.use(createSupportSearchRouter({ conn, supportAuth }));
  r.use(createSupportRecordRouter({ conn, supportAuth, recordView }));
  r.use(createSupportInvestigationRouter({ conn, supportAuth, recordView }));
  return { router: r, supportAuth };
}
