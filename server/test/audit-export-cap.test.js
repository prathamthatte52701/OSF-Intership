// The audit-log CSV follows the same cap, headers and audit entry as the other admin exports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip } from '../testSupport/mongo.js';
import { adminHarness } from '../testSupport/adminHarness.js';

test('audit-log export is capped, marked truncated and recorded once per export', { skip }, async () => {
  const { db, api, admin } = await adminHarness(), boss = await admin('SUPER_ADMIN'), other = await admin('OSF_ADMIN');
  const ts = new Date().toISOString();
  await db.collection('audit_logs').insertMany(Array.from({ length: 5003 }, (_, i) => ({ _id: `bulk-${String(i).padStart(5, '0')}`, actor_role: 'admin', actor_id: 'seed', action: 'probe.bulk', resource_id: `r${i}`, created_at: ts })));
  const exportEntries = () => db.collection('audit_logs').find({ action: 'export.admin' }).toArray();

  // Over the cap: the first 5000 rows, flagged, named as truncated, and one audit entry that the query cannot shape.
  const big = await api('/admin/audit-logs/export.csv?action=probe.bulk&actor_id=intruder&actor_role=support&created_at=1999-01-01', { cookie: boss.cookie });
  assert.equal(big.status, 200);
  assert.deepEqual([big.text.split('\r\n').length, big.text.split('\r\n')[0]], [5001, '"Time","Actor role","Actor ID","Action","Resource ID","Previous value","New value"']);
  assert.match(big.text, /"probe\.bulk"/);
  assert.deepEqual([big.headers['x-export-truncated'], big.headers['x-export-row-limit'], big.headers['content-disposition']], ['true', '5000', 'attachment; filename="audit-log-truncated.csv"']);
  const logged = await exportEntries();
  assert.equal(logged.length, 1);
  assert.deepEqual([logged[0].actor_id, logged[0].actor_role, logged[0].resource_id, logged[0].kind, logged[0].truncated, logged[0].row_count], [boss.id, 'admin', 'audit-logs', 'audit-logs', true, 5000]);
  assert.ok(Date.parse(logged[0].created_at) > Date.parse('2026-01-01'));

  // Under the cap: complete, not marked, and each export is one more entry.
  const small = await api('/admin/audit-logs/export.csv?action=export.admin', { cookie: boss.cookie });
  assert.equal(small.status, 200);
  assert.deepEqual([small.headers['x-export-truncated'], small.headers['content-disposition']], ['false', 'attachment; filename="audit-log.csv"']);
  const entries = await exportEntries();
  assert.deepEqual([entries.length, entries.filter(e => e.truncated === false).length], [2, 1]);

  // Only a Super Admin exports, and a refused request records nothing.
  assert.equal((await api('/admin/audit-logs/export.csv', { cookie: other.cookie })).status, 403);
  assert.equal((await api('/admin/audit-logs/export.csv')).status, 401);
  assert.equal((await exportEntries()).length, 2);
});
