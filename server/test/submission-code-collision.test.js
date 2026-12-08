import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Collection } from 'mongodb';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
import { createApplicationsRepo } from '../repositories/mongo/applications.js';
process.env.NODE_ENV = 'test';
process.env.OTP_HMAC_SECRET = 'submission-collision-test-only-secret-32chars';
const mongo = await useThrowawayDb(), db = mongo?.db;
const backend = mongo && await import('../index.js');
const server = backend && createServer(backend.app);
if (server) { backend.app.set('trust proxy', 'loopback'); await new Promise(r => server.listen(0, '127.0.0.1', r)); }
const base = server && `http://127.0.0.1:${server.address().port}/api`; let ip = 0;
test.after(async () => { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } await backend?.closeDatabase(); await mongo?.drop(); });
async function api(f, path, body, method = 'PUT') {
  const res = await fetch(`${base}/student/applications/${f.application}/${path}`, { method, headers: { cookie: f.studentCookie, 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${++ip % 240 + 1}` }, body: JSON.stringify(body) });
  const data = await res.json(); return { status: res.status, body: data, text: JSON.stringify(data) };
}
const submit = (f, body = frdWork) => api(f, 'submission', body);
const stored = f => db.collection('submissions').findOne({ application_id: f.application });
const versions = f => db.collection('submission_versions').countDocuments({ application_id: f.application });
async function started() {
  const f = await workflowFixture(db);
  assert.equal((await api(f, 'start', {}, 'POST')).status, 200);
  return f;
}
async function pair() {
  const f = await started(), other = await started();
  assert.equal((await submit(other)).status, 200);
  return { f, other, occupied: await stored(other) };
}
const state = f => Promise.all([
  db.collection('applications').findOne({ _id: f.application }), db.collection('challenges').findOne({ _id: f.challenge }),
  db.collection('companies').findOne({ _id: f.company }),
]);

// Alter the attempted write, then execute the real indexed Mongo operation. Never fabricate an
// E11000 or transaction result: the partial unique index must raise the actual collision.
function intercept(f, transform, onError) {
  const original = Collection.prototype.updateOne; let calls = 0;
  Collection.prototype.updateOne = function (filter, update, ...rest) {
    if (this.collectionName === 'submissions' && filter.application_id === f.application && update?.$set?.submission_code) update = transform(update, ++calls);
    const result = original.call(this, filter, update, ...rest);
    return onError && this.collectionName === 'submissions' && filter.application_id === f.application
      ? result.catch(error => { onError(error); throw error; }) : result;
  };
  return { calls: () => calls, restore: () => { Collection.prototype.updateOne = original; } };
}

test('an actual submission-code collision retries the transaction with a fresh code and no duplicate effects', { skip }, async () => {
  const { f, other, occupied } = await pair(), before = await state(f);
  const hook = intercept(f, (update, attempt) => attempt === 1 ? { ...update, $set: { ...update.$set, submission_code: occupied.submission_code } } : update);
  let res;
  try { res = await submit(f); } finally { hook.restore(); }
  assert.equal(res.status, 200, res.text); assert.equal(hook.calls(), 2);
  const current = await stored(f);
  assert.notEqual(current.submission_code, occupied.submission_code);
  assert.match(current.submission_code, /^OSF-[A-Z0-9]{8}$/);
  assert.deepEqual(await stored(other), occupied);
  assert.equal(await versions(f), 1);
  const after = await state(f);
  assert.equal(after[0].status, 'SUBMITTED'); assert.equal(after[1].accepted_count, 1);
  assert.equal(after[1].operation_revision, before[1].operation_revision + 1);
  assert.equal(after[2].operation_revision, before[2].operation_revision + 1);
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS' }), 2, 'one start and one submit');
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.admin, event: 'SUBMISSION_RECEIVED', resource_id: f.application }), 1);
  assert.equal((await submit(f, { ...frdWork, finalResults: 'Additional boundary checks completed.' })).status, 200);
  assert.equal((await stored(f)).submission_code, current.submission_code, 'resubmission keeps the allocated code');
  assert.equal(await versions(f), 2);
});

test('repeated real code collisions have a bounded actionable failure and roll back every attempted write', { skip }, async () => {
  const { f, occupied } = await pair(), before = await state(f);
  const hook = intercept(f, update => ({ ...update, $set: { ...update.$set, submission_code: occupied.submission_code } }));
  let res;
  try { res = await submit(f); } finally { hook.restore(); }
  assert.equal(res.status, 503, res.text); assert.match(res.body.error, /try again/i);
  assert.ok(hook.calls() >= 2 && hook.calls() <= 5, 'retry count is bounded');
  assert.doesNotMatch(res.text, /E11000|submissions_code_uq|duplicate key/);
  assert.deepEqual(await state(f), before);
  assert.equal(await stored(f), null); assert.equal(await versions(f), 0);
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS' }), 1, 'only the earlier start');
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.admin, event: 'SUBMISSION_RECEIVED', resource_id: f.application }), 0);
});

test('an unrelated actual unique-key error is never mistaken for a code collision or retried', { skip }, async () => {
  const { f, occupied } = await pair(), before = await state(f);
  const hook = intercept(f, update => ({ ...update, $setOnInsert: { ...update.$setOnInsert, _id: occupied._id } }));
  let res;
  try { res = await submit(f); } finally { hook.restore(); }
  assert.equal(res.status, 409, res.text); assert.equal(hook.calls(), 1);
  assert.deepEqual(await state(f), before);
  assert.equal(await stored(f), null); assert.equal(await versions(f), 0);
});

test('a deadline passing after an allocation collision is rechecked before any retry can save work', { skip }, async () => {
  const { f, occupied } = await pair(), initial = Date.now, now = Date.now();
  const afterDeadline = Date.parse((await state(f))[0].individual_deadline) + 1;
  const hook = intercept(f, update => ({ ...update, $set: { ...update.$set, submission_code: occupied.submission_code } }), error => {
    if (error.code === 11000) Date.now = () => afterDeadline;
  });
  let saved;
  try {
    saved = await createApplicationsRepo(mongo).saveSubmission({ id: `deadline-${f.application}`, applicationId: f.application, studentId: f.student,
      work: { project_title: frdWork.projectTitle, solution_description: frdWork.solutionDescription, approach: frdWork.approach, final_results: frdWork.finalResults },
      now, ts: new Date(now).toISOString() });
  } finally { Date.now = initial; hook.restore(); }
  assert.equal(saved, false, 'the repository refuses work after the effective deadline');
  assert.equal(await stored(f), null); assert.equal(await versions(f), 0);
});
