// Contact & Investigation Panel §7: investigator access to sensitive records is recorded.
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { skip } from '../testSupport/mongo.js';
import { supportHarness } from '../testSupport/supportHarness.js';
import { investigatedRecord } from '../testSupport/supportRecords.js';

test('each sensitive record view writes one entry that the caller cannot shape, and never blocks the read', { skip }, async t => {
  const { conn, db, api, support } = await supportHarness(), reader = await support(), f = await investigatedRecord(db);
  await db.collection('contact_requests').insertOne({ _id: 'trail-1', requester_type: 'STUDENT', requester_id: f.account, requester_email: `${f.account}@example.test`, subject: 'Question', description: 'Body.',
    student_id: f.student, company_id: f.company, challenge_id: f.challenge, submission_id: f.code, attachments: [], created_at: f.at(20) });
  const trail = () => db.collection('audit_logs').find({ action: /^support\./ }).toArray();
  // Anything the caller says about who or when is ignored.
  const spoof = '?actor_id=someone-else&actor_role=admin&created_at=1999-01-01&action=nothing';
  const sensitive = [
    [`/support/students/${f.student}`, 'support.view.student', f.student],
    [`/support/companies/${f.company}`, 'support.view.company', f.company],
    [`/support/submissions/${f.code}`, 'support.view.submission', f.application],
    [`/support/submissions/${f.code}/evaluation`, 'support.view.evaluation', f.application],
    [`/support/submissions/${f.code}/history`, 'support.view.history', f.application],
    ['/support/investigations/trail-1', 'support.view.investigation', 'trail-1'],
  ];
  for (const [path, action, resource] of sensitive) {
    await db.collection('audit_logs').deleteMany({});
    const response = await api(`${path}${spoof}`, { cookie: reader.cookie });
    assert.equal(response.status, 200, response.text);
    const entries = await trail();
    assert.equal(entries.length, 1, path);
    assert.deepEqual([entries[0].action, entries[0].resource_id, entries[0].record_id, entries[0].actor_role, entries[0].actor_id], [action, resource, resource, 'support', reader.id], path);
    assert.ok(Date.parse(entries[0].created_at) > Date.parse('2026-01-01'));
  }

  // Lists, search, the overview, requests and challenges are not record views; neither is a miss.
  await db.collection('audit_logs').deleteMany({});
  for (const path of ['/support/overview', '/support/contact-requests', '/support/contact-requests/trail-1', `/support/search?q=${f.student}`, `/support/challenges/${f.challenge}`,
    '/support/students/nobody', '/support/submissions/OSF-NOTHING', '/support/investigations/nothing', `/support/submissions/${f.code}/file`]) await api(path, { cookie: reader.cookie });
  assert.equal((await api(`/support/students/${f.student}`)).status, 401);
  assert.deepEqual(await trail(), []);

  // The logger itself writes identity and time after the details, so details can never replace them.
  const { createGovernanceRepo } = await import('../repositories/mongo/governance.js');
  await createGovernanceRepo(conn).audit({ role: 'support', id: reader.id }, 'support.view.student', f.student, { actor_id: 'spoofed', actor_role: 'admin', action: 'spoofed', resource_id: 'spoofed', created_at: '1999-01-01' });
  const [entry] = await trail();
  assert.deepEqual([entry.actor_id, entry.actor_role, entry.action, entry.resource_id, entry.created_at.startsWith('1999')], [reader.id, 'support', 'support.view.student', f.student, false]);

  // When the audit write fails, the record is still returned.
  const { createSupportRouter } = await import('../support.js');
  const mini = express().use(createSupportRouter({ conn, governance: { audit: async () => { throw new Error('audit store down'); } }, sendAdminOtp: async () => {} }).router);
  const server = createServer(mini); await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); });
  const warnings = [], warn = console.warn;
  console.warn = message => warnings.push(message);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/support/students/${f.student}`, { headers: { cookie: reader.cookie } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).student.profile.fullName, 'Workflow Student');
  } finally { console.warn = warn; }
  assert.match(warnings.join(' '), /could not be recorded/);
});
