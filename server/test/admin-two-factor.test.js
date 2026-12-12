// Two-factor can only be switched on while the code can be sent, and a Super Admin can switch it off for a stuck account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { skip } from '../testSupport/mongo.js';
import { adminHarness } from '../testSupport/adminHarness.js';
import { hashPassword, newId } from '../security.js';

const password = () => `Aa1!${randomBytes(18).toString('base64url')}`;
const codeIn = message => message.text.match(/\b\d{6}\b/)[0];

test('two-factor cannot be enabled without mail, and a Super Admin can reset a stuck account', { skip }, async t => {
  const { db, api, admin } = await adminHarness();
  const mail = await import('../mail.js');
  const sent = [];
  t.after(() => mail.setMailSenderForTests(undefined));
  async function account(extra = {}) {
    const id = newId(), secret = password();
    await db.collection('admin_users').insertOne({ _id: id, email: `${id}@example.test`, full_name: 'Stuck Admin', role: 'OSF_ADMIN', account_status: 'ACTIVE', password_hash: await hashPassword(secret), ...extra });
    return { id, email: `${id}@example.test`, password: secret };
  }
  const boss = await admin('SUPER_ADMIN'), mine = await admin('OSF_ADMIN');

  await t.test('enabling is refused while email delivery is not configured', async () => {
    const saved = { user: process.env.EMAIL_USER, pass: process.env.EMAIL_APP_PASSWORD };
    delete process.env.EMAIL_USER; delete process.env.EMAIL_APP_PASSWORD; mail.setMailSenderForTests(undefined);
    try {
      const refused = await api('/admin/auth/two-factor/request', { method: 'POST', cookie: mine.cookie, body: { enabled: true } });
      assert.deepEqual([refused.status, refused.body.code, refused.body.error], [409, 'EMAIL_NOT_CONFIGURED', 'Two-factor cannot be switched on until email delivery is configured.']);
      const row = await db.collection('admin_users').findOne({ _id: mine.id });
      assert.equal(row.two_factor_setup_hash, undefined, 'no confirmation code was stored');
      assert.equal(row.two_factor_enabled, undefined);
    } finally { Object.assign(process.env, Object.fromEntries(Object.entries({ EMAIL_USER: saved.user, EMAIL_APP_PASSWORD: saved.pass }).filter(([, v]) => v !== undefined))); }
  });

  await t.test('the self-service enable and disable flows are unchanged when mail works', async () => {
    mail.setMailSenderForTests(async message => { sent.push(message); });
    const user = await account(), cookie = (await api('/admin/auth/login', { method: 'POST', body: { email: user.email, password: user.password } })).setCookie.split(';')[0];
    assert.equal((await api('/admin/auth/two-factor/request', { method: 'POST', cookie, body: { enabled: true } })).status, 200);
    assert.equal((await api('/admin/auth/two-factor/confirm', { method: 'POST', cookie, body: { code: '000000' } })).status, 400);
    assert.deepEqual((await api('/admin/auth/two-factor/confirm', { method: 'POST', cookie, body: { code: codeIn(sent.at(-1)) } })).body, { twoFactorEnabled: true });
    const login = await api('/admin/auth/login', { method: 'POST', body: { email: user.email, password: user.password } });
    assert.equal(login.body.twoFactorRequired, true);
    assert.equal(login.setCookie, null);
    assert.equal((await api('/admin/auth/login/verify-2fa', { method: 'POST', body: { pendingToken: login.body.pendingToken, code: codeIn(sent.at(-1)) } })).status, 200);
    assert.equal((await api('/admin/auth/two-factor/request', { method: 'POST', cookie, body: { enabled: false } })).status, 200);
    assert.deepEqual((await api('/admin/auth/two-factor/confirm', { method: 'POST', cookie, body: { code: codeIn(sent.at(-1)) } })).body, { twoFactorEnabled: false });
  });

  await t.test('sign-in stays fail-closed when the code cannot be sent', async () => {
    mail.setMailSenderForTests(async () => { throw new Error('mail is down'); });
    const stuck = await account({ two_factor_enabled: true });
    const login = await api('/admin/auth/login', { method: 'POST', body: { email: stuck.email, password: stuck.password } });
    assert.equal(login.status, 503);
    assert.equal(login.setCookie, null);
    assert.deepEqual([await db.collection('admin_sessions').countDocuments({ admin_id: stuck.id }), await db.collection('admin_login_challenges').countDocuments({ admin_id: stuck.id })], [0, 0]);
  });

  await t.test('a Super Admin switches another admin\'s two-factor off, and only off', async () => {
    mail.setMailSenderForTests(async message => { sent.push(message); });
    const stuck = await account({ two_factor_enabled: true, two_factor_setup_hash: 'stale', two_factor_setup_enabled: true, two_factor_setup_expires_at: Date.now() + 60000 });
    const reset = id => api(`/admin/users/${id}/two-factor/reset`, { method: 'POST', cookie: boss.cookie, body: { enabled: true } });
    const done = await reset(stuck.id);
    assert.equal(done.status, 200, done.text);
    assert.deepEqual([done.body.user.id, done.body.user.twoFactorEnabled], [stuck.id, false]);
    assert.equal(JSON.stringify(done.body).includes('password'), false);
    const row = await db.collection('admin_users').findOne({ _id: stuck.id });
    assert.deepEqual([row.two_factor_enabled, row.two_factor_setup_hash, row.two_factor_setup_enabled], [false, undefined, undefined]);
    const entries = await db.collection('audit_logs').find({ action: 'admin.two_factor.reset' }).toArray();
    assert.equal(entries.length, 1);
    assert.deepEqual([entries[0].actor_id, entries[0].actor_role, entries[0].resource_id, entries[0].previous_value, entries[0].new_value], [boss.id, 'admin', stuck.id, { enabled: true }, { enabled: false }]);
    // The account signs in again with its password.
    assert.equal((await api('/admin/auth/login', { method: 'POST', body: { email: stuck.email, password: stuck.password } })).body.authenticated, true);
    // Repeating it changes and records nothing; the body cannot switch it on.
    assert.equal((await reset(stuck.id)).status, 200);
    assert.equal((await db.collection('admin_users').findOne({ _id: stuck.id })).two_factor_enabled, false);
    assert.equal(await db.collection('audit_logs').countDocuments({ action: 'admin.two_factor.reset' }), 1);
    // Not for the caller's own account, not for an unknown one, and not for anyone but a Super Admin.
    assert.equal((await reset(boss.id)).status, 409);
    assert.equal((await reset('no-such-admin')).status, 404);
    const target = await account({ two_factor_enabled: true });
    for (const role of ['OSF_ADMIN', 'EVALUATOR']) {
      const other = await admin(role);
      assert.equal((await api(`/admin/users/${target.id}/two-factor/reset`, { method: 'POST', cookie: other.cookie })).status, 403, role);
    }
    assert.equal((await api(`/admin/users/${target.id}/two-factor/reset`, { method: 'POST' })).status, 401);
    assert.equal((await db.collection('admin_users').findOne({ _id: target.id })).two_factor_enabled, true);
  });
});
