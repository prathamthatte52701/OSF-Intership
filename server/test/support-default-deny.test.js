// Contact & Investigation Panel §2 and §7: every route in the app, probed with a Support Investigator's
// credentials. Nothing outside /support may open for that role. A new route that needs no sign-in has to be
// added to PUBLIC on purpose, or this fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { skip } from '../testSupport/mongo.js';
import { adminHarness } from '../testSupport/adminHarness.js';
import { registeredRoutes } from '../testSupport/routes.js';
import { hashPassword, newId, newSecret, sha256 } from '../security.js';

// Open to any visitor without signing in; a support session adds nothing to them.
const PUBLIC = new Set([
  'GET /health', 'GET /registration-options', 'GET /policies', 'GET /challenges', 'GET /challenges/:id',
  'POST /registrations', 'POST /registrations/:id/resend-otp', 'POST /registrations/:id/verify-email', 'POST /registrations/:id/resend-setup',
  'POST /registration-logo', 'POST /auth/resend-password-setup', 'POST /auth/setup-password', 'POST /auth/login', 'POST /auth/logout',
  'POST /auth/forgot-password', 'POST /auth/reset-password',
  'POST /student/auth/register', 'POST /student/auth/verify-email', 'POST /student/auth/resend-otp', 'POST /student/auth/login',
  'POST /student/auth/logout', 'POST /student/auth/forgot-password', 'POST /student/auth/reset-password',
  'POST /admin/auth/login', 'POST /admin/auth/login/verify-2fa',
  'POST /support/auth/login', 'POST /support/auth/login/verify-2fa',
]);
// The only routes a support session opens.
const SUPPORT_ONLY = new Set(['GET /support/auth/session', 'POST /support/auth/logout',
  'GET /support/challenges/:id', 'GET /support/submissions/:id', 'GET /support/submissions/:id/file',
  'GET /support/submissions/:id/evaluation', 'GET /support/submissions/:id/history',
  'GET /support/investigations/:requestId',
  'GET /support/companies/:id', 'GET /support/students/:id', 'GET /support/search', 'GET /support/overview', 'GET /support/contact-requests', 'GET /support/contact-requests/:id', 'GET /support/contact-requests/:id/attachments/:attachmentId',
]);

test('default deny: a Support Investigator reaches nothing but /support', { skip }, async t => {
  const { db, api } = await adminHarness();
  const { app } = await import('../index.js');
  const id = newId(), email = `${id}@example.test`, password = `Aa1!${randomBytes(18).toString('base64url')}`, token = newSecret();
  await db.collection('admin_users').insertOne({ _id: id, email, role: 'SUPPORT_INVESTIGATOR', account_status: 'ACTIVE', password_hash: await hashPassword(password) });
  await db.collection('admin_sessions').insertOne({ _id: newId(), admin_id: id, token_hash: sha256(token), expires_at: Date.now() + 3600000 });
  const support = (await api('/support/auth/login', { method: 'POST', body: { email, password } })).setCookie.split(';')[0];
  const jars = { 'support session': support, 'forged admin session': `osf_admin_session=${token}` };

  const routes = registeredRoutes(app);
  const keys = routes.map(r => `${r.method} ${r.path}`);
  assert.ok(keys.length > 100, `only ${keys.length} routes were found`);
  assert.deepEqual([...PUBLIC, ...SUPPORT_ONLY].filter(key => !keys.includes(key)), [], 'listed routes that no longer exist');
  assert.deepEqual(routes.filter(r => /^\/support(\/|$)/i.test(r.path) && r.method !== 'GET' && !/^\/support\/auth\/(login|login\/verify-2fa|logout)$/.test(r.path)), []);

  const open = [], report = [];
  for (const { method, path } of routes) {
    const key = `${method} ${path}`;
    if (PUBLIC.has(key)) { report.push(`${key} | public, no sign-in`); continue; }
    if (SUPPORT_ONLY.has(key)) { report.push(`${key} | reachable: own support session`); continue; }
    const statuses = [];
    for (const [label, cookie] of Object.entries(jars)) {
      const response = await api(path.replace(/:[A-Za-z]+/g, 'probe-id'), { method, cookie, ...(['GET', 'HEAD'].includes(method) ? {} : { body: {} }) });
      statuses.push(response.status);
      if (![401, 403].includes(response.status)) open.push(`${label}: ${key} -> ${response.status}`);
    }
    report.push(`${key} | refused ${statuses.join(' / ')}`);
  }
  if (process.env.ROUTE_TABLE) for (const line of report.sort()) t.diagnostic(`ROUTE ${line}`);
  assert.deepEqual(open, []);
});
