import { osfScoreDocument } from '../testSupport/osfScore.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { challengeInput } from '../workflowRules.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'evaluation-scale-test-only-secret-32chars';
const mongo = await useThrowawayDb(), db = mongo?.db;
const backend = mongo && await import('../index.js');
const server = backend && createServer(backend.app);
if (server) { backend.app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await backend?.closeDatabase(); await mongo?.drop(); });
async function api(f, query) {
  const res = await fetch(`${base}/admin/evaluations?${new URLSearchParams(query)}`, { headers: { cookie: f.adminCookie, 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}` } });
  const body = await res.json(); return { status: res.status, body, text: JSON.stringify(body) };
}
async function delivered() {
  const f = await workflowFixture(db), ts = new Date().toISOString();
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED', updated_at: ts, candidate_notes: 'COMPANY_ONLY_LIST_SENTINEL' } });
  await db.collection('submissions').insertOne({ _id: `sub-${f.application}`, application_id: f.application, submitted_at: ts, submission_code: `OSF-${f.application}` });
  return f;
}

test('evaluation list preserves combined filters, escaped search, stable pages, total and safe list projections', { skip }, async () => {
  const f = await delivered(), other = await delivered();
  await db.collection('students').updateOne({ _id: f.student }, { $set: { full_name: 'A.*Literal', email: 'PRIVATE_STUDENT_LIST_SENTINEL' } });
  await db.collection('students').updateOne({ _id: other.student }, { $set: { full_name: 'Another student' } });
  await db.collection('applications').updateOne({ _id: other.application }, { $set: { challenge_id: f.challenge, status: 'UNDER_REVIEW', updated_at: new Date(Date.now() - 60000).toISOString() } });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { accepted_count: 2 } });
  await db.collection('osf_evaluations').insertOne({ _id: f.application, application_id: f.application, challenge_id: f.challenge, ...osfScoreDocument([7, 7, 6], 66.6667), internal_notes: 'OSF_PRIVATE_LIST_SENTINEL' });
  const page1 = await api(f, { challengeId: f.challenge, limit: 1, page: 1 });
  const page2 = await api(f, { challengeId: f.challenge, limit: 1, page: 2 });
  for (const res of [page1, page2]) { assert.equal(res.status, 200); assert.equal(res.body.total, 2); assert.equal(res.body.evaluations.length, 1); assert.doesNotMatch(res.text, /PRIVATE_LIST_SENTINEL|COMPANY_ONLY_LIST_SENTINEL|PRIVATE_STUDENT_LIST_SENTINEL/); }
  assert.equal(page1.body.evaluations[0].id, f.application);
  assert.equal(page1.body.evaluations[0].evaluation.total, 66.6667); assert.equal(page1.body.evaluations[0].evaluation.maximum, 100);
  assert.equal(page2.body.evaluations[0].id, other.application);
  for (const [evaluated, id] of [['true', f.application], ['false', other.application]]) {
    const res = await api(f, { challengeId: f.challenge, evaluated });
    assert.equal(res.status, 200); assert.equal(res.body.total, 1); assert.equal(res.body.evaluations[0].id, id);
  }
  const literal = await api(f, { challengeId: f.challenge, search: 'A.*', status: 'SUBMITTED', evaluated: 'true' });
  assert.equal(literal.status, 200); assert.equal(literal.body.total, 1); assert.equal(literal.body.evaluations[0].id, f.application);
  const empty = await api(f, { challengeId: f.challenge, search: 'not present' });
  assert.equal(empty.status, 200); assert.equal(empty.body.total, 0); assert.deepEqual(empty.body.evaluations, []);
});

test('one filtered page works when unrelated submitted application IDs exceed a real16MB distinct result', { skip }, async () => {
  const f = await delivered(), other = await delivered();
  const total = 240000, width = 5000, ts = new Date().toISOString();
  const people = 2400, baseChallenge = await db.collection('challenges').findOne({ _id: other.challenge });
  const profiles = Array.from({ length: people }, (_, i) => ({ _id: `load-student-${other.student}-${i}`, account_id: `load-account-${other.account}-${i}`, full_name: `Scale Student ${i}`, profile_visible: 0 }));
  await db.collection('student_users').insertMany(profiles.map((p, i) => ({ _id: p.account_id, email: `scale-${i}-${other.account}@example.test`, email_verified: 1, account_status: 'ACTIVE' })));
  await db.collection('students').insertMany(profiles);
  const challenges = Array.from({ length: total / people }, (_, i) => ({ ...baseChallenge, ...challengeInput({ expectedDeliverables: 'Source and documentation.' }, baseChallenge), _id: `${other.challenge}-${i}`, candidate_count: people, accepted_count: people }));
  await db.collection('challenges').insertMany(challenges);
  // 64-character IDs fit the API's supported ID bound. Use real indexed MongoDB documents,
  // not a fabricated distinct() result or a lowered BSON limit. Other-challenge volume must
  // never be gathered into a client-side $in before this challenge's page is selected.
  for (let offset = 0; offset < total; offset += width) {
    const ids = Array.from({ length: Math.min(width, total - offset) }, (_, i) => `load-${String(offset + i).padStart(59, '0')}`);
    await db.collection('applications').insertMany(ids.map((id, i) => ({ _id: id, challenge_id: challenges[Math.floor((offset + i) / people)]._id, student_id: profiles[(offset + i) % people]._id,
      status: 'SUBMITTED', status_revision: 2, started_at: new Date(Date.now() - 10000).toISOString(), individual_deadline: new Date(Date.now() + 86400000).toISOString(), updated_at: ts })));
    await db.collection('submissions').insertMany(ids.map(id => ({ _id: id, application_id: id, submitted_at: ts })));
  }
  assert.ok(await db.collection('submissions').countDocuments({}) > total);
  await assert.rejects(db.collection('submissions').distinct('application_id', { submitted_at: { $ne: null } }), error => /16\s?mb|distinct.*(big|large)/i.test(error.message), 'fixture exceeds the real MongoDB distinct response limit');
  const res = await api(f, { challengeId: f.challenge, limit: 1 });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.total, 1); assert.equal(res.body.evaluations.length, 1);
  assert.equal(res.body.evaluations[0].id, f.application);
});
