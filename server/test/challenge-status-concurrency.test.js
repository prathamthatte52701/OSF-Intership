import test from 'node:test';
import assert from 'node:assert/strict';
import { Collection } from 'mongodb';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { createMongoRepositories } from '../repositories/mongo/index.js';
import { createWorkflowRepo } from '../repositories/mongo/workflow.js';
import { challengeInput } from '../workflowRules.js';

const mongo = await useThrowawayDb(), db = mongo?.db;
const repos = mongo && await createMongoRepositories(mongo), g = repos?.governance;
const w = mongo && createWorkflowRepo(mongo, g);
test.after(async () => mongo?.drop());
const notes = f => db.collection('notifications').find({ account_id: f.student, event: 'CHALLENGE_STATUS' }).toArray();
async function fresh() {
  const f = await workflowFixture(db), c = await db.collection('challenges').findOne({ _id: f.challenge });
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: challengeInput({ expectedDeliverables: 'Source and guide.' }, c) });
  return f;
}

test('a challenge status write matching no document returns409 and emits no notification', { skip }, async () => {
  const f = await fresh(), originals = {};
  // Execute the actual Mongo operation against a nonexistent ID: do not fake matchedCount or transaction semantics.
  for (const name of ['updateOne', 'findOneAndUpdate']) {
    originals[name] = Collection.prototype[name];
    Collection.prototype[name] = function (filter, update, ...rest) {
      if (this.collectionName === 'challenges' && filter._id === f.challenge && update?.$set?.status) filter = { ...filter, _id: `${f.challenge}-missing` };
      return originals[name].call(this, filter, update, ...rest);
    };
  }
  try { await assert.rejects(w.transition(f.challenge, 'PAUSED', f.company), { status: 409 }); }
  finally { for (const name of Object.keys(originals)) Collection.prototype[name] = originals[name]; }
  assert.equal((await db.collection('challenges').findOne({ _id: f.challenge })).status, 'PUBLISHED');
  assert.equal((await notes(f)).length, 0);
});

test('concurrent pause and close requested from the same revision have one winner, while later sequential close works', { skip }, async () => {
  const f = await fresh();
  let count = 0, bothReady, firstCommitted;
  const both = new Promise(r => { bothReady = r; }), committed = new Promise(r => { firstCommitted = r; });
  const scheduled = { ...g, transaction: async fn => {
    if (++count === 1) {
      await both;
      try { return await g.transaction(fn); } finally { firstCommitted(); }
    }
    bothReady(); await committed;
    return g.transaction(fn);
  } };
  const concurrent = createWorkflowRepo(mongo, scheduled);
  const result = await Promise.allSettled([concurrent.transition(f.challenge, 'PAUSED', f.company), concurrent.transition(f.challenge, 'CLOSED', f.company)]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(result.find(r => r.status === 'rejected').reason.status, 409);
  assert.equal((await notes(f)).length, 1);
  const paused = await db.collection('challenges').findOne({ _id: f.challenge });
  assert.equal(paused.status, 'PAUSED'); assert.equal(paused.status_revision, 1);
  const closed = await w.transition(f.challenge, 'CLOSED', f.company);
  assert.equal(closed.status, 'CLOSED'); assert.equal(closed.status_revision, 2);
  assert.equal((await notes(f)).length, 2);
});

test('valid lifecycle responses equal persisted state; wrong ownership and notification failures make no change', { skip }, async () => {
  const f = await fresh(), other = await fresh();
  await assert.rejects(w.transition(f.challenge, 'PAUSED', other.company), { status: 404 });
  const failing = createWorkflowRepo(mongo, { ...g, notify: async () => { throw new Error('injected status notification failure'); } });
  await assert.rejects(failing.transition(f.challenge, 'PAUSED', f.company), /injected/);
  assert.equal((await db.collection('challenges').findOne({ _id: f.challenge })).status, 'PUBLISHED');
  assert.equal((await notes(f)).length, 0);
  for (const status of ['PAUSED', 'PUBLISHED', 'CLOSED', 'ARCHIVED']) {
    const changed = await w.transition(f.challenge, status, f.company);
    assert.deepEqual(changed, await db.collection('challenges').findOne({ _id: f.challenge }));
  }
  assert.equal((await notes(f)).length, 4);
});
