import { InputError } from './validation.js';
import { cookieValue } from './security.js';
export const COOKIE_NAMES = Object.freeze({ company: 'osf_session', student: 'osf_student_session', admin: 'osf_admin_session', support: 'osf_support_session' });

// Role classification only: adminAuth must still validate the admin token and account.
// Keep cookie parsing in the session layer and give signed-in other roles a consistent403.
export function osfOnly(req, _res, next) {
  if (!cookieValue(req, COOKIE_NAMES.admin) && (cookieValue(req, COOKIE_NAMES.company) || cookieValue(req, COOKIE_NAMES.student) || cookieValue(req, COOKIE_NAMES.support))) {
    return next(new InputError('This action is available to OSF administrators only.', 403));
  }
  next();
}
export function sessionPolicy(role, rememberMe = false) {
  if (typeof rememberMe !== 'boolean') throw new InputError('Remember Me must be true or false.');
  const staff = role === 'admin' || role === 'support'; // short, non-persistent sessions only
  if (staff && rememberMe) throw new InputError('Remember Me is not available for admins.');
  const seconds = staff ? 4 * 3600 : rememberMe ? 30 * 86400 : 12 * 3600;
  return { seconds, persistent: !staff && rememberMe };
}
export function sessionCookie(role, token, rememberMe = false, clear = false) {
  const p = sessionPolicy(role, rememberMe);
  return `${COOKIE_NAMES[role]}=${clear ? '' : encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/${clear ? '; Max-Age=0' : p.persistent ? `; Max-Age=${p.seconds}` : ''}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
}
export function protectOrigin(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const path = req.originalUrl || req.url || '';
  // Express matches routes without regard to case, so these two branches do too.
  const adminRoute = /^\/api\/admin(?:\/|$)/i.test(path);
  const supportRoute = /^\/api\/support(?:\/|$)/i.test(path);
  const allowed = (supportRoute ? process.env.SUPPORT_APP_ORIGIN || 'http://localhost:4500'
    : adminRoute ? process.env.ADMIN_APP_ORIGIN || 'http://localhost:4000' : process.env.APP_ORIGIN || 'http://localhost:3000').replace(/\/$/, '');
  const origin = req.get('origin');
  if ((origin && origin !== allowed) || req.get('sec-fetch-site') === 'cross-site') return next(new InputError('Request origin is not allowed.', 403, { code: 'ORIGIN_NOT_ALLOWED', next: 'Reload the page and try again.' }));
  // Non-browser API clients do not supply Origin. Browser cross-site requests are rejected above.
  next();
}
