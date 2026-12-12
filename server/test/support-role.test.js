// Contact & Investigation Panel §2, §6, §7: these must fail loudly if the read-only lock ever regresses.
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { skip } from '../testSupport/mongo.js';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { registeredRoutes } from '../testSupport/routes.js';
import { hashOtp, hashPassword, newId, newSecret, sha256 } from '../security.js';

const password = () => `Aa1!${randomBytes(18).toString('base64url')}`;

// The calls the Admin Panel would let an admin make; a support investigator must get 403 on every one.
const adminCalls = application => [
  ['GET', '/admin/audit-logs'], ['GET', '/admin/evaluations'], ['GET', '/admin/applications'], ['GET', '/admin/companies'], ['GET', '/admin/dashboard'],
  ['PUT', `/admin/evaluations/${application}`], ['POST', `/admin/evaluations/${application}/feedback/publish`],
  ['POST', `/admin/evaluations/${application}/open`], ['POST', `/admin/applications/${application}/status`],
];

async function setup() {
  const h = await adminHarness();
  async function account(role, extra = {}) {
    const id = newId(), secret = password(), email = `${id}@example.test`;
    await h.db.collection('admin_users').insertOne({ _id: id, email, full_name: `Account ${role}`, role, account_status: 'ACTIVE', password_hash: await hashPassword(secret), ...extra });
    return { id, email, password: secret };
  }
  async function forge(collection, cookie, adminId) {
    const token = newSecret();
    await h.db.collection(collection).insertOne({ _id: newId(), admin_id: adminId, token_hash: sha256(token), expires_at: Date.now() + 3600000 });
    return `${cookie}=${token}`;
  }
  const signIn = async (panel, user, headers) => h.api(`/${panel}/auth/login`, { method: 'POST', body: { email: user.email, password: user.password }, headers });
  return { ...h, account, forge, signIn };
}

// One app and database per file: the harness closes both when the outer test ends.
test('the Support Investigator role is read-only and separate from the Admin Panel', { skip }, async t => {
  const { conn, db, api, admin, account, forge, signIn } = await setup();

  await t.test('a support investigator signs in to the support namespace and reaches nothing in the Admin Panel', async () => {
    const fixture = await workflowFixture(db), investigator = await account('SUPPORT_INVESTIGATOR');
    await db.collection('applications').updateOne({ _id: fixture.application }, { $set: { status: 'SUBMITTED' } });

    const login = await signIn('support', investigator);
    assert.equal(login.status, 200, login.text);
    assert.match(login.setCookie, /^osf_support_session=[^;]+; HttpOnly; SameSite=Lax; Path=\/$/);
    const cookie = login.setCookie.split(';')[0];
    const session = await api('/support/auth/session', { cookie });
    assert.deepEqual([session.status, session.body.role, session.body.email], [200, 'SUPPORT_INVESTIGATOR', investigator.email]);
    const stored = await db.collection('support_sessions').findOne({ admin_id: investigator.id });
    assert.ok(stored.expires_at - Date.now() <= 4 * 3600000 && stored.expires_at_date);

    // Correct credentials still give no admin session.
    const admin = await signIn('admin', investigator);
    assert.equal(admin.status, 403, admin.text);
    assert.equal(admin.setCookie, null);
    assert.equal(await db.collection('admin_sessions').countDocuments({ admin_id: investigator.id }), 0);
    const remember = await api('/support/auth/login', { method: 'POST', body: { email: investigator.email, password: investigator.password, rememberMe: true } });
    assert.equal(remember.status, 400);

    // With the support cookie, and again with an admin session row forged for the same account.
    const forged = await forge('admin_sessions', 'osf_admin_session', investigator.id);
    for (const [label, jar] of [['support cookie', cookie], ['forged admin session', forged]]) {
      for (const [method, path] of adminCalls(fixture.application)) {
        const response = await api(path, { method, cookie: jar, ...(method === 'GET' ? {} : { body: { status: 'UNDER_REVIEW' } }) });
        assert.equal(response.status, 403, `${label}: ${method} ${path} returned ${response.status} ${response.text}`);
      }
    }
    assert.equal((await db.collection('applications').findOne({ _id: fixture.application })).status, 'SUBMITTED');
    assert.equal(await db.collection('osf_evaluations').countDocuments({}), 0);
    // The admin portal still shows its sign-in page in a browser that holds only the support cookie.
    assert.equal((await api('/admin/auth/session', { cookie })).status, 401);

    assert.equal((await api('/support/auth/session')).status, 401);
    const out = await api('/support/auth/logout', { method: 'POST', cookie });
    assert.equal(out.status, 200, out.text);
    assert.equal((await api('/support/auth/session', { cookie })).status, 401);
  });

  await t.test('admin roles are refused by the support namespace, and sessions end when an account leaves a panel', async () => {
    for (const role of ['EVALUATOR', 'OSF_ADMIN', 'SUPER_ADMIN']) {
      const user = await account(role);
      const adminLogin = await signIn('admin', user);
      assert.equal(adminLogin.status, 200, adminLogin.text);
      assert.equal((await api('/support/auth/session', { cookie: adminLogin.setCookie.split(';')[0] })).status, 401, role);
      const supportLogin = await signIn('support', user);
      assert.equal(supportLogin.status, 403, `${role}: ${supportLogin.text}`);
      assert.equal(supportLogin.setCookie, null);
      assert.equal((await api('/support/auth/session', { cookie: await forge('support_sessions', 'osf_support_session', user.id) })).status, 403, role);
    }
    // A legacy account with no role is a Super Admin, not a support investigator.
    const legacy = await account('SUPER_ADMIN');
    await db.collection('admin_users').updateOne({ _id: legacy.id }, { $unset: { role: '' } });
    assert.equal((await signIn('support', legacy)).status, 403);
    assert.equal((await signIn('admin', legacy)).status, 200);

    // The Super Admin can create and re-assign the role; unknown roles stay rejected.
    const boss = await admin('SUPER_ADMIN'), asBoss = (path, method, body) => api(path, { method, cookie: boss.cookie, body });
    const created = await asBoss('/admin/users', 'POST', { email: 'new.investigator@example.test', name: 'New Investigator', role: 'SUPPORT_INVESTIGATOR', password: password() });
    assert.equal(created.status, 201, created.text);
    assert.equal((await asBoss('/admin/users', 'POST', { email: 'unknown@example.test', name: 'Unknown', role: 'SUPPORT', password: password() })).status, 400);
    // A role change must name the role: nothing is filled in for the caller.
    for (const body of [{}, { role: '' }, { role: null }, { role: 'SUPPORT' }]) assert.equal((await asBoss(`/admin/users/${created.body.user.id}/role`, 'PUT', body)).status, 400, JSON.stringify(body));
    assert.equal((await db.collection('admin_users').findOne({ _id: created.body.user.id })).role, 'SUPPORT_INVESTIGATOR');
    assert.equal((await api('/admin/users', { cookie: boss.cookie })).body.users.find(u => u.id === created.body.user.id).role, 'SUPPORT_INVESTIGATOR');

    const mover = await admin('EVALUATOR');
    assert.equal((await asBoss(`/admin/users/${mover.id}/role`, 'PUT', { role: 'SUPPORT_INVESTIGATOR' })).status, 200);
    assert.equal(await db.collection('admin_sessions').countDocuments({ admin_id: mover.id }), 0);
    assert.equal((await api('/admin/evaluations', { cookie: mover.cookie })).status, 401);
    const supportCookie = await forge('support_sessions', 'osf_support_session', mover.id);
    assert.equal((await api('/support/auth/session', { cookie: supportCookie })).status, 200);
    assert.equal((await asBoss(`/admin/users/${mover.id}/role`, 'PUT', { role: 'EVALUATOR' })).status, 200);
    assert.equal(await db.collection('support_sessions').countDocuments({ admin_id: mover.id }), 0);
    await forge('support_sessions', 'osf_support_session', created.body.user.id);
    assert.equal((await asBoss(`/admin/users/${created.body.user.id}/deactivate`, 'POST', {})).status, 200);
    assert.equal(await db.collection('support_sessions').countDocuments({ admin_id: created.body.user.id }), 0);
    // A support investigator is not an evaluator.
    const idle = await account('SUPPORT_INVESTIGATOR');
    const fixture = await workflowFixture(db);
    assert.equal((await asBoss(`/admin/evaluations/${fixture.application}/assignee`, 'PUT', { assignedEvaluatorId: idle.id })).status, 409);

    // Admin notices go to Admin Panel accounts only.
    const { createGovernanceRepo } = await import('../repositories/mongo/governance.js');
    await createGovernanceRepo(conn).admins('PROBE', 'probe', 'A probe notice.', {});
    assert.equal(await db.collection('notifications').countDocuments({ event: 'PROBE', account_id: idle.id }), 0);
    assert.ok(await db.collection('notifications').countDocuments({ event: 'PROBE' }) > 0);

    // One lockout covers both sign-in pages.
    const target = await account('SUPPORT_INVESTIGATOR'), from = { 'x-forwarded-for': '203.0.113.9' };
    for (let i = 0; i < 10; i++) assert.equal((await signIn('admin', { ...target, password: 'wrong' }, from)).status, 401);
    assert.equal((await signIn('support', target, from)).status, 429);
  });

  await t.test('the whole /support namespace refuses writes, and registers only GET routes', async () => {
    const cookie = (await signIn('support', await account('SUPPORT_INVESTIGATOR'))).setCookie.split(';')[0];
    const paths = ['/support', '/support/auth/session', '/support/auth', '/support/contact-requests/abc', '/support/nothing/here', '/SUPPORT/anything', '/support/auth/login/extra'];
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      for (const path of method === 'POST' ? paths : [...paths, '/support/auth/login', '/support/auth/logout']) {
        for (const jar of [cookie, undefined]) {
          const response = await api(path, { method, cookie: jar, body: {} });
          assert.equal(response.status, 403, `${method} ${path} returned ${response.status} ${response.text}`);
        }
      }
    }
    assert.equal((await api('/support/nothing/here', { cookie })).status, 404);

    const { app } = await import('../index.js');
    const support = registeredRoutes(app).filter(r => /^\/support(\/|$)/i.test(r.path));
    assert.ok(support.length >= 4, 'support routes were found');
    const writes = support.filter(r => r.method !== 'GET').map(r => `${r.method} ${r.path}`).sort();
    assert.deepEqual(writes, ['POST /support/auth/login', 'POST /support/auth/login/verify-2fa', 'POST /support/auth/logout']);
  });

  await t.test('support writes are accepted from the support panel origin only', async () => {
    const origins = { support: process.env.SUPPORT_APP_ORIGIN || 'http://localhost:4500', admin: process.env.ADMIN_APP_ORIGIN || 'http://localhost:4000', public: process.env.APP_ORIGIN || 'http://localhost:3000' };
    const user = await account('SUPPORT_INVESTIGATOR'), body = { email: user.email, password: user.password };
    for (const path of ['/support/auth/login', '/SUPPORT/auth/login']) {
      for (const [name, origin] of Object.entries(origins)) {
        const response = await api(path, { method: 'POST', body, headers: { origin } });
        assert.equal(response.status, name === 'support' ? 200 : 403, `${name} on ${path}: ${response.text}`);
        if (name !== 'support') assert.equal(response.body.code, 'ORIGIN_NOT_ALLOWED');
      }
    }
    // The other panels keep their own origins, and reads are not origin-checked.
    assert.equal((await api('/admin/auth/login', { method: 'POST', body, headers: { origin: origins.support } })).body.code, 'ORIGIN_NOT_ALLOWED');
    for (const origin of Object.values(origins)) assert.equal((await api('/support/auth/session', { headers: { origin } })).status, 401);
  });

  await t.test('admin writes are origin-checked whatever the case of the path', async () => {
    const publicOrigin = process.env.APP_ORIGIN || 'http://localhost:3000', adminOrigin = process.env.ADMIN_APP_ORIGIN || 'http://localhost:4000';
    const body = { email: 'nobody@example.test', password: 'wrong' };
    for (const path of ['/admin/auth/login', '/ADMIN/auth/login', '/Admin/auth/login', '/aDmIn/auth/login']) {
      const refused = await api(path, { method: 'POST', body, headers: { origin: publicOrigin, 'sec-fetch-site': 'same-site' } });
      assert.deepEqual([refused.status, refused.body.code], [403, 'ORIGIN_NOT_ALLOWED'], path);
      const accepted = await api(path, { method: 'POST', body, headers: { origin: adminOrigin } });
      assert.equal(accepted.status, 401, `${path}: ${accepted.text}`);
    }
  });

  await t.test('the optional email code works for support, and a code never crosses between the two panels', async t => {
    const { createGovernanceRepo } = await import('../repositories/mongo/governance.js');
    const { createSupportRouter } = await import('../support.js');
    // The same router with a capturing mail sender, so no message leaves the machine.
    const sent = [], mini = express();
    mini.use(express.json(), createSupportRouter({ conn, governance: createGovernanceRepo(conn), sendAdminOtp: async m => sent.push(m) }).router);
    mini.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
    const server = createServer(mini); await new Promise(r => server.listen(0, '127.0.0.1', r));
    t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); });
    const post = async (path, body) => { const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: res.status, body: await res.json(), setCookie: res.headers.get('set-cookie') }; };

    const investigator = await account('SUPPORT_INVESTIGATOR', { two_factor_enabled: true });
    const first = await post('/support/auth/login', { email: investigator.email, password: investigator.password });
    assert.equal(first.body.twoFactorRequired, true);
    assert.equal(first.setCookie, null);
    assert.equal(sent[0].to, investigator.email);
    const code = { pendingToken: first.body.pendingToken, code: sent[0].otp };
    const crossed = await api('/admin/auth/login/verify-2fa', { method: 'POST', body: code });
    assert.equal(crossed.status, 403, crossed.text);
    assert.equal(await db.collection('admin_sessions').countDocuments({ admin_id: investigator.id }), 0);
    const done = await post('/support/auth/login/verify-2fa', code);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.match(done.setCookie, /^osf_support_session=/);

    const owner = await account('SUPER_ADMIN', { two_factor_enabled: true }), pendingToken = newSecret(), expires = Date.now() + 60000;
    await db.collection('admin_login_challenges').insertOne({ _id: newId(), token_hash: sha256(pendingToken), admin_id: owner.id, otp_hash: hashOtp('123456').toString('hex'), expires_at: expires, expires_at_date: new Date(expires), remember_me: false });
    assert.equal((await post('/support/auth/login/verify-2fa', { pendingToken, code: '123456' })).status, 403);
    assert.equal(await db.collection('support_sessions').countDocuments({ admin_id: owner.id }), 0);
    assert.equal((await api('/admin/auth/login/verify-2fa', { method: 'POST', body: { pendingToken, code: '123456' } })).status, 200);
  });
});
