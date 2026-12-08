import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { challengeInput } from '../workflowRules.js';
import { decideShortlist } from '../shortlist.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'shortlist-race-test-only-secret-32chars';
const mongo = await useThrowawayDb(), db = mongo?.db;
const backend = mongo && await import('../index.js');
const server = backend && createServer(backend.app);
if (server) { backend.app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await backend?.closeDatabase(); await mongo?.drop(); });
async function api(path, cookie, body, method = 'POST') {
  const res = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}` }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
async function pair(size = 1) {
  const f = await workflowFixture(db), other = await workflowFixture(db);
  const c = await db.collection('challenges').findOne({ _id: f.challenge });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { ...challengeInput({ expectedDeliverables: 'Source and guide.', shortlistSize: size }, c), accepted_count: 2 } });
  await db.collection('applications').updateMany({ _id: { $in: [f.application, other.application] } }, { $set: { challenge_id: f.challenge, status: 'UNDER_REVIEW' } });
  return { ...f, ids: [f.application, other.application] };
}
const batch = (f, id) => api(`/admin/challenges/${f.challenge}/shortlist`, f.adminCookie, { shortlisted: [id] });
const single = (f, id) => api(`/admin/applications/${id}/status`, f.adminCookie, { status: 'SHORTLISTED' });

test('disjoint concurrent batches, single-status writes and mixed decisions never exceed the shortlist limit', { skip }, async () => {
  for (const modes of [[batch, batch], [single, single], [batch, single]]) {
    const f = await pair();
    const result = await Promise.all(modes.map((send, i) => send(f, f.ids[i])));
    assert.deepEqual(result.map(r => r.status).sort(), [200, 409], JSON.stringify(result));
    assert.match(result.find(r => r.status === 409).body.error, /limited to 1/);
    assert.equal(await db.collection('applications').countDocuments({ challenge_id: f.challenge, status: 'SHORTLISTED' }), 1);
    assert.equal(await db.collection('notifications').countDocuments({ event: 'APPLICATION_STATUS', account_id: { $in: (await db.collection('applications').find({ challenge_id: f.challenge }).toArray()).map(a => a.student_id) } }), 1);
  }
});

test('exact-limit decision succeeds and identical replay changes no application, challenge, notification or audit', { skip }, async () => {
  const f = await pair(2), body = { shortlisted: f.ids };
  assert.equal((await api(`/admin/challenges/${f.challenge}/shortlist`, f.adminCookie, body)).status, 200);
  const snapshot = async () => Promise.all(['applications', 'challenges', 'notifications', 'audit_logs'].map(name => db.collection(name).find({}).sort({ _id: 1 }).toArray()));
  const before = await snapshot();
  const replay = await api(`/admin/challenges/${f.challenge}/shortlist`, f.adminCookie, body);
  assert.equal(replay.status, 200); assert.equal(replay.body.changed, 0);
  assert.deepEqual(await snapshot(), before);
});

test('a company cannot lower the setting below held places, and a failed decision rolls its revision back', { skip }, async () => {
  const f = await pair(2);
  assert.equal((await api(`/admin/challenges/${f.challenge}/shortlist`, f.adminCookie, { shortlisted: f.ids })).status, 200);
  const lower = await api(`/company/challenges/${f.challenge}`, f.companyCookie, { shortlistSize: 1 }, 'PUT');
  assert.equal(lower.status, 409); assert.match(lower.body.error, /limited|selected|shortlist/i);
  assert.equal((await db.collection('challenges').findOne({ _id: f.challenge })).shortlist_size, 2);
  const other = await pair(2), g = createGovernanceRepo(mongo);
  const before = await db.collection('challenges').findOne({ _id: other.challenge });
  const failing = { ...g, notify: async () => { throw new Error('injected shortlist failure'); } };
  await assert.rejects(decideShortlist({ db, g: failing }, other.challenge, { shortlisted: other.ids }, { role: 'admin', id: other.admin }), /injected/);
  assert.deepEqual(await db.collection('challenges').findOne({ _id: other.challenge }), before);
  assert.equal(await db.collection('applications').countDocuments({ challenge_id: other.challenge, status: 'SHORTLISTED' }), 0);
});
