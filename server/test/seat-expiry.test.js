import test from 'node:test';
import assert from 'node:assert/strict';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { createMongoRepositories } from '../repositories/mongo/index.js';
import { createWorkflowRepo } from '../repositories/mongo/workflow.js';
import { changeApplicationStatus } from '../applicationStatus.js';
import { challengeEligibility } from '../eligibility.js';
import { repairAcceptedCounts } from '../scripts/repair-accepted-counts.js';

const mongo = await useThrowawayDb(), db = mongo?.db;
const repos = mongo && await createMongoRepositories(mongo);
const g = repos?.governance, w = mongo && createWorkflowRepo(mongo, g);
const iso = offset => new Date(Date.now() + offset).toISOString();
const challenge = f => db.collection('challenges').findOne({ _id: f.challenge });
const application = f => db.collection('applications').findOne({ _id: f.application });
const actor = { role: 'system', id: 'seat-regression' };
test.after(async () => mongo?.drop());

test('accepted but never started expires at the overall deadline through the student sweep, exactly once', { skip }, async () => {
  const f = await workflowFixture(db);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { overall_deadline: iso(-1000) } });
  for (let i = 0; i < 2; i++) {
    const rows = await repos.applications.listForStudent(f.student, Date.now(), iso(0));
    assert.equal(rows.find(a => a.id === f.application).status, 'EXPIRED');
    assert.equal((await challenge(f)).accepted_count, 0);
  }
  assert.equal((await application(f)).status, 'EXPIRED');
  assert.equal(await db.collection('notifications').countDocuments({ account_id: f.student, event: 'APPLICATION_STATUS' }), 1);
});

test('company sweep also expires accepted unstarted work and releases exactly one seat', { skip }, async () => {
  const f = await workflowFixture(db);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { overall_deadline: iso(-1000) } });
  for (let i = 0; i < 2; i++) {
    assert.equal((await repos.applications.listForChallenge(f.challenge, Date.now(), iso(0)))[0].status, 'EXPIRED');
    assert.equal((await challenge(f)).accepted_count, 0);
  }
});

test('withdrawal racing a replay releases one seat, never two or negative', { skip }, async () => {
  const f = await workflowFixture(db);
  const result = await Promise.allSettled([w.withdraw(f.application, f.student), w.withdraw(f.application, f.student)]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(result.find(r => r.status === 'rejected').reason.status, 409);
  assert.equal((await challenge(f)).accepted_count, 0);
  assert.equal((await application(f)).status, 'WITHDRAWN');
  await assert.rejects(g.transaction(opts => changeApplicationStatus({ db, g }, f.application, 'EXPIRED', actor, opts)), { status: 409 });
  assert.equal((await challenge(f)).accepted_count, 0);
});

test('in-progress expiry frees a full challenge for another student, but never after the final deadline', { skip }, async () => {
  const f = await workflowFixture(db), other = await workflowFixture(db);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { candidate_count: 1 } });
  assert.equal((await challengeEligibility(db, f.challenge, other.student)).code, 'CAPACITY_REACHED');
  await w.start(f.application, f.student);
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { individual_deadline: iso(-1000) } });
  await Promise.all([
    repos.applications.listForStudent(f.student, Date.now(), iso(0)),
    repos.applications.listForChallenge(f.challenge, Date.now(), iso(0)),
  ]);
  assert.equal((await application(f)).status, 'EXPIRED');
  assert.equal((await challenge(f)).accepted_count, 0);
  assert.equal((await challengeEligibility(db, f.challenge, other.student)).eligible, true);
  await w.accept(f.challenge, other.student);
  assert.equal((await challenge(f)).accepted_count, 1);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { overall_deadline: iso(-1000) } });
  await repos.applications.listForStudent(other.student, Date.now(), iso(0));
  assert.equal((await challenge(f)).accepted_count, 0);
  assert.equal((await challengeEligibility(db, f.challenge, f.student)).code, 'CHALLENGE_UNAVAILABLE');
});

test('submitted work holds its seat throughout OSF and company decisions, including terminal outcomes', { skip }, async () => {
  for (const outcome of ['SELECTED', 'NOT_SELECTED', 'NOT_SHORTLISTED']) {
    const f = await workflowFixture(db);
    await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED', individual_deadline: iso(-1000) } });
    const path = outcome === 'NOT_SHORTLISTED' ? ['UNDER_REVIEW', outcome] : ['UNDER_REVIEW', 'CROSS_QUESTIONING', 'SHORTLISTED', 'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', outcome];
    for (const to of path) {
      await g.transaction(opts => changeApplicationStatus({ db, g }, f.application, to, actor, opts));
      await repos.applications.listForStudent(f.student, Date.now(), iso(0));
      await repos.applications.listForChallenge(f.challenge, Date.now(), iso(0));
      assert.equal((await application(f)).status, to);
      assert.equal((await challenge(f)).accepted_count, 1, to);
    }
  }
});

test('suspension preserves accepted and in-progress seats; expiry cannot partially commit on notification failure', { skip }, async () => {
  for (const status of ['ACCEPTED', 'IN_PROGRESS']) {
    const f = await workflowFixture(db);
    await db.collection('applications').updateOne({ _id: f.application }, { $set: { status, individual_deadline: iso(-1000) } });
    await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { status: 'SUSPENDED', overall_deadline: iso(-1000) } });
    await repos.applications.listForStudent(f.student, Date.now(), iso(0));
    await repos.applications.listForChallenge(f.challenge, Date.now(), iso(0));
    assert.equal((await application(f)).status, status);
    assert.equal((await challenge(f)).accepted_count, 1);
  }
  const f = await workflowFixture(db);
  const failing = { ...g, notify: async () => { throw new Error('injected expiry notification failure'); } };
  await assert.rejects(g.transaction(opts => changeApplicationStatus({ db, g: failing }, f.application, 'EXPIRED', actor, opts)), /injected/);
  assert.equal((await application(f)).status, 'ACCEPTED');
  assert.equal((await challenge(f)).accepted_count, 1);
  assert.equal(await db.collection('audit_logs').countDocuments({ resource_id: f.application }), 0);
});

test('repair derives seats from every holding status and a second run leaves identical documents', { skip }, async () => {
  const f = await workflowFixture(db);
  const holding = ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'CROSS_QUESTIONING', 'SHORTLISTED', 'NOT_SHORTLISTED', 'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED'];
  const releasing = ['PENDING', 'REJECTED', 'WITHDRAWN', 'EXPIRED'];
  await db.collection('applications').deleteOne({ _id: f.application });
  await db.collection('applications').insertMany([...holding, ...releasing].map(status => ({ _id: `${f.application}-${status}`, challenge_id: f.challenge, student_id: `${f.student}-${status}`, status })));
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { accepted_count: 999 } });
  assert.ok((await repairAcceptedCounts(mongo)).changed > 0);
  assert.equal((await challenge(f)).accepted_count, holding.length);
  const before = await db.collection('challenges').find({}).sort({ _id: 1 }).toArray();
  assert.equal((await repairAcceptedCounts(mongo)).changed, 0);
  assert.deepEqual(await db.collection('challenges').find({}).sort({ _id: 1 }).toArray(), before);
});

test('direct expiry rechecks the deadline and current state instead of expiring future or submitted work', { skip }, async () => {
  const f = await workflowFixture(db);
  await repos.applications.markExpired(f.application, iso(0));
  assert.equal((await application(f)).status, 'ACCEPTED');
  await w.start(f.application, f.student);
  await repos.applications.markExpired(f.application, iso(0));
  assert.equal((await application(f)).status, 'IN_PROGRESS');
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED', individual_deadline: iso(-1000) } });
  assert.equal((await repos.applications.markExpired(f.application, iso(0))).status, 'SUBMITTED');
  assert.equal((await challenge(f)).accepted_count, 1);
});
