import test from 'node:test';
import assert from 'node:assert/strict';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { createApplicationsRepo } from '../repositories/mongo/applications.js';
const mongo = await useThrowawayDb();
const repo = mongo && createApplicationsRepo(mongo);
test.after(async () => mongo?.drop());

test('applications repository does not expose the retired apply entry that bypasses self-accept eligibility', { skip }, () => {
  assert.equal(Object.hasOwn(repo, 'apply'), false);
});

test('applications repository does not expose the unused direct status writer that bypasses the guarded lifecycle', { skip }, () => {
  assert.equal(Object.hasOwn(repo, 'markInProgress'), false);
});
