import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { skip } from '../testSupport/mongo.js';
import { adminHarness } from '../testSupport/adminHarness.js';

test('the development script creates two support accounts that can sign in', { skip }, async t => {
  const { conn, db, api } = await adminHarness();
  const { installSupportAccounts, sharedDevelopmentPassword, SUPPORT_ACCOUNTS } = await import('../scripts/development-data.js');

  // The password is generated here and read back from a throwaway credentials file in the same layout.
  const generated = `Aa1!${randomBytes(18).toString('base64url')}`, folder = await mkdtemp(join(tmpdir(), 'osf-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(join(folder, 'accounts.md'), `# Local accounts\r\n\r\n## Shared demo password\r\n\r\n\`${generated}\`\r\n`);
  const password = await sharedDevelopmentPassword(join(folder, 'accounts.md'));
  assert.equal(password, generated);

  assert.equal((await installSupportAccounts(conn, { password })).length, 2);
  assert.deepEqual(await installSupportAccounts(conn, { password }), [], 'running it again adds nothing');
  assert.equal(await db.collection('admin_users').countDocuments({ role: 'SUPPORT_INVESTIGATOR' }), 2);
  for (const { email, name } of SUPPORT_ACCOUNTS) {
    const row = await db.collection('admin_users').findOne({ email });
    assert.deepEqual([row.account_status, row.two_factor_enabled, row.full_name], ['ACTIVE', false, name]);
    assert.equal(row.password, undefined);
    assert.ok(row.password_hash.startsWith('$argon2id$'));
    const login = await api('/support/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(login.status, 200, login.text);
    const session = await api('/support/auth/session', { cookie: login.setCookie.split(';')[0] });
    assert.deepEqual([session.status, session.body.email, session.body.name], [200, email, name]);
  }

  // A mistyped flag stops the script before it connects; it never becomes the full reset.
  const script = fileURLToPath(new URL('../scripts/development-data.js', import.meta.url));
  const typo = spawnSync(process.execPath, [script, '--database=unidentified', '--execute', '--support-account'], { encoding: 'utf8' });
  assert.notEqual(typo.status, 0);
  assert.match(typo.stderr, /Unknown argument: --support-account\./);

  // The development-database guard: an unknown name, production, or a taken email change nothing.
  const elsewhere = { ...conn, db: { databaseName: 'live', collection: name => db.collection(name) } };
  await assert.rejects(installSupportAccounts(elsewhere, { password }), /positively identified/);
  const unmarked = { ...conn, db: { databaseName: 'test', collection: name => db.collection(name) } };
  await assert.rejects(installSupportAccounts(unmarked, { password }), /positively identified/);
  const mode = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try { await assert.rejects(installSupportAccounts(conn, { password }), /production/); } finally { process.env.NODE_ENV = mode; }
  await db.collection('admin_users').updateOne({ email: SUPPORT_ACCOUNTS[0].email }, { $set: { role: 'EVALUATOR' } });
  await db.collection('admin_users').deleteOne({ email: SUPPORT_ACCOUNTS[1].email });
  await assert.rejects(installSupportAccounts(conn, { password }), /another role/);
  assert.equal(await db.collection('admin_users').countDocuments({ email: SUPPORT_ACCOUNTS[1].email }), 0);
});
