import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { createGovernanceRouter, requireRole, ADMIN_ROLES } from '../governance.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
import { backfillAdminRoles } from '../scripts/backfill-admin-roles.js';
import { bootstrapAdmin } from '../scripts/bootstrap-admin.js';
import { ensureIndexes } from '../repositories/mongo/ensureIndexes.js';

test('legacy role backfill is idempotent, preserves explicit roles and session roles feed the reusable guard', async () => {
  const conn = await useThrowawayDb(), db = conn.db;
  await ensureIndexes(db);
  const f = await workflowFixture(db);
  const app = express(); app.use(express.json());
  const deny = (_req, res) => res.sendStatus(401);
  const { router, adminAuth } = createGovernanceRouter({ conn, governance: createGovernanceRepo(conn), requireCompanyAuth: deny, requireStudentAuth: deny });
  app.use(router);
  app.get('/restricted', adminAuth, requireRole('SUPER_ADMIN'), (_req, res) => res.json({ allowed: true }));
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message }));
  const server = createServer(app); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const get = async path => { const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: { cookie: f.adminCookie } }); return { status: res.status, body: await res.json() }; };
  try {
    assert.equal((await get('/admin/auth/session')).body.role, 'SUPER_ADMIN');
    assert.equal((await get('/restricted')).status, 200);
    assert.deepEqual(await backfillAdminRoles(conn), { changed: 1 });
    assert.deepEqual(await backfillAdminRoles(conn), { changed: 0 });
    for (const role of ADMIN_ROLES) {
      await db.collection('admin_users').updateOne({ _id: f.admin }, { $set: { role } });
      assert.equal((await get('/admin/auth/session')).body.role, role);
      assert.equal((await get('/restricted')).status, role === 'SUPER_ADMIN' ? 200 : 403);
      assert.deepEqual(await backfillAdminRoles(conn), { changed: 0 });
    }
    await db.collection('admin_users').updateOne({ _id: f.admin }, { $set: { role: 'UNKNOWN' } });
    assert.equal((await get('/restricted')).status, 403);
  } finally { server.closeAllConnections(); await new Promise(r => server.close(r)); await conn.drop(); }
});

test('bootstrap defaults to SUPER_ADMIN, validates explicit roles and password reset preserves the role', async () => {
  const conn = await useThrowawayDb();
  try {
    await ensureIndexes(conn.db);
    await assert.rejects(bootstrapAdmin(conn, { email: 'first@example.test', password: 'StrongAdmin!2026', role: 'INVALID' }), /role/);
    await bootstrapAdmin(conn, { email: 'first@example.test', password: 'StrongAdmin!2026' });
    assert.equal((await conn.db.collection('admin_users').findOne({})).role, 'SUPER_ADMIN');
    await bootstrapAdmin(conn, { email: 'first@example.test', password: 'OtherStrong!2026', reset: true, role: 'EVALUATOR' });
    assert.equal((await conn.db.collection('admin_users').findOne({})).role, 'SUPER_ADMIN');
  } finally { await conn.drop(); }
});
