import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { verifyPassword } from '../security.js';
const { db, api, admin } = await adminHarness();
const input = { name: 'New Evaluator', email: 'new-evaluator@example.test', password: 'StrongAdmin!2026', role: 'EVALUATOR' };

test('only Super Admin creates, lists, changes roles and deactivates admins; passwords never leave storage', async () => {
  const boss = await admin();
  for (const role of ['EVALUATOR', 'OSF_ADMIN']) {
    const u = await admin(role);
    for (const [path, method, body] of [['/admin/users', 'GET'], ['/admin/users', 'POST', input], [`/admin/users/${boss.id}/role`, 'PUT', { role: 'EVALUATOR' }], [`/admin/users/${boss.id}/deactivate`, 'POST']]) {
      assert.equal((await api(path, { method, body, cookie: u.cookie })).status, 403);
    }
  }
  const created = await api('/admin/users', { method: 'POST', cookie: boss.cookie, body: input });
  assert.equal(created.status, 201, created.text); const id = created.body.user.id;
  const stored = await db.collection('admin_users').findOne({ _id: id });
  assert.ok(await verifyPassword(stored.password_hash, input.password));
  assert.doesNotMatch(created.text, /password|hash/);
  const list = await api('/admin/users', { cookie: boss.cookie }); assert.equal(list.status, 200); assert.ok(list.body.users.some(u => u.id === id)); assert.doesNotMatch(list.text, /password|hash/);
  assert.equal((await api(`/admin/users/${id}/role`, { method: 'PUT', cookie: boss.cookie, body: { role: 'OSF_ADMIN' } })).body.user.role, 'OSF_ADMIN');
  await db.collection('admin_sessions').insertOne({ _id: 'managed-session', admin_id: id, token_hash: 'managed-token', expires_at: Date.now() + 10000 });
  assert.equal((await api(`/admin/users/${id}/deactivate`, { method: 'POST', cookie: boss.cookie })).body.user.accountStatus, 'INACTIVE');
  assert.equal(await db.collection('admin_sessions').countDocuments({ admin_id: id }), 0);
  assert.equal((await api('/admin/users', { method: 'POST', cookie: boss.cookie, body: input })).status, 409);
  for (const patch of [{ password: 'weak' }, { role: 'GUEST' }]) assert.equal((await api('/admin/users', { method: 'POST', cookie: boss.cookie, body: { ...input, ...patch } })).status, 400);
  assert.doesNotMatch(JSON.stringify(await db.collection('audit_logs').find({ action: /^admin\./ }).toArray()), /password_hash|StrongAdmin/);
});

test('self changes are forbidden and racing Super Admin removals preserve an active operator', async () => {
  const a = await admin(), b = await admin();
  // Isolate the two operators for the last-Super-Admin invariant.
  await db.collection('admin_users').updateMany({ _id: { $nin: [a.id, b.id] }, role: 'SUPER_ADMIN' }, { $set: { role: 'OSF_ADMIN' } });
  for (const [path, body] of [[`/admin/users/${a.id}/role`, { role: 'EVALUATOR' }], [`/admin/users/${a.id}/deactivate`, undefined]]) assert.equal((await api(path, { method: body ? 'PUT' : 'POST', cookie: a.cookie, body })).status, 409);
  const results = await Promise.all([api(`/admin/users/${b.id}/deactivate`, { method: 'POST', cookie: a.cookie }), api(`/admin/users/${a.id}/role`, { method: 'PUT', cookie: b.cookie, body: { role: 'EVALUATOR' } })]);
  assert.equal(results.filter(r => r.status === 200).length, 1, JSON.stringify(results));
  assert.ok(results.some(r => [401, 403, 409].includes(r.status)));
  assert.equal(await db.collection('admin_users').countDocuments({ role: 'SUPER_ADMIN', account_status: 'ACTIVE' }), 1);
});
