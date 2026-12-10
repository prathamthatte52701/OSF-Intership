import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { sha256, cookieValue } from './security.js';

const windowMs = 15 * 60 * 1000;
const sessionCollections = { osf_session: 'sessions', osf_student_session: 'student_sessions', osf_admin_session: 'admin_sessions', osf_support_session: 'support_sessions' };
const exemptPaths = new Set(['/api/health', '/api/auth/session', '/api/student/auth/session', '/api/admin/auth/session', '/api/support/auth/session']);

export function sendTooMany(res, retryAfterSeconds, message = 'Too many requests. Please try again later.') {
  const seconds = Math.max(1, Math.ceil(retryAfterSeconds));
  res.set('Retry-After', String(seconds));
  return res.status(429).json({ error: message });
}

// Only a live server-side session qualifies for the larger per-session bucket.
export function createGeneralLimiter(db) {
  const bucket = req => req.osfRateBucket ||= (async () => {
    for (const [name, collection] of Object.entries(sessionCollections)) {
      const token = cookieValue(req, name);
      if (!token || token.length > 128) continue;
      const hash = sha256(token);
      if (await db.collection(collection).findOne({ token_hash: hash, expires_at: { $gt: Date.now() } }, { projection: { _id: 1 } })) return { key: `s:${name}:${hash}`, limit: 600 };
    }
    return { key: `ip:${ipKeyGenerator(req.ip || '')}`, limit: 100 };
  })();
  return rateLimit({
    windowMs, standardHeaders: 'draft-8', legacyHeaders: false,
    limit: async req => (await bucket(req)).limit,
    keyGenerator: async req => (await bucket(req)).key,
    skip: req => exemptPaths.has(req.originalUrl.split('?')[0]),
    handler: (req, res) => sendTooMany(res, (req.rateLimit.resetTime - Date.now()) / 1000),
  });
}

// Failed-login limiter, keyed by IP + attempted identifier. Counts failures only; success clears the key.
// ponytail: in-memory, single process; move to a shared store if the API is ever scaled out.
function createFailedLoginLimiter({ limit = 10, windowLengthMs = windowMs } = {}) {
  const entries = new Map();
  const keyFor = (req, identifier) => `${ipKeyGenerator(req.ip || '')}|${String(identifier).trim().toLowerCase().slice(0, 254)}`;
  const live = key => {
    const entry = entries.get(key);
    if (entry && entry.resetAt <= Date.now()) { entries.delete(key); return null; }
    return entry || null;
  };
  return {
    /** Seconds the caller must wait, or 0 when the attempt may proceed. */
    blockedFor(req, identifier) {
      const entry = live(keyFor(req, identifier));
      return entry && entry.count >= limit ? Math.ceil((entry.resetAt - Date.now()) / 1000) : 0;
    },
    fail(req, identifier) {
      const key = keyFor(req, identifier);
      const entry = live(key) || { count: 0, resetAt: Date.now() + windowLengthMs };
      entry.count += 1;
      entries.set(key, entry);
      if (entries.size > 10_000) for (const [k, v] of entries) if (v.resetAt <= Date.now()) entries.delete(k);
    },
    reset(req, identifier) { entries.delete(keyFor(req, identifier)); },
  };
}
export const failedLoginLimiter = createFailedLoginLimiter();
export const loginBlockedMessage = 'Too many failed sign-in attempts. Please try again later.';
