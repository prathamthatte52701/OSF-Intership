import '../env.js';
import { pathToFileURL } from 'node:url';
import { connectMongo } from '../repositories/mongo/connect.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
import { upgradeLegacyOsfScore } from '../osfScores.js';
import { scoreStatesToRetain, retainExistingScoreRevisions, scoredRubricSnapshot } from '../osfScoreHistory.js';
import { InputError } from '../validation.js';

export async function backfillOsfScoreHistory(conn) {
  const g = createGovernanceRepo(conn); let revisionsAdded = 0, snapshotsAdded = 0;
  for await (const { _id } of conn.db.collection('osf_evaluations').find({}, { projection: { _id: 1 } })) {
    const result = await g.transaction(async opts => {
      const old = await conn.db.collection('osf_evaluations').findOne({ _id }, opts);
      if (!old) return { revisions: 0, snapshots: 0 };
      let complete = Boolean(old.rubric_snapshot);
      for (const state of scoreStatesToRetain(old)) if (!await conn.db.collection('osf_score_revisions').findOne({ application_id: state.application_id, revision: state.score_revision }, opts)) complete = false;
      if (complete) return { revisions: 0, snapshots: 0 };
      // Same write lock as scoring; a repeated completed backfill performs no writes.
      const lock = await conn.db.collection('applications').updateOne({ _id: old.application_id }, { $inc: { operation_revision: 1 } }, opts);
      if (!lock.matchedCount) throw new InputError('An orphaned evaluation needs history review.', 409);
      const upgraded = await upgradeLegacyOsfScore(conn.db, _id, opts);
      const revisions = await retainExistingScoreRevisions(conn.db, upgraded, opts);
      if (!upgraded.rubric_snapshot) await conn.db.collection('osf_evaluations').updateOne({ _id }, { $set: { rubric_snapshot: await scoredRubricSnapshot(conn.db, upgraded, opts) } }, opts);
      return { revisions, snapshots: upgraded.rubric_snapshot ? 0 : 1 };
    });
    revisionsAdded += result.revisions; snapshotsAdded += result.snapshots;
  }
  return { revisionsAdded, snapshotsAdded };
}
async function main() {
  const database = process.argv.find(a => a.startsWith('--database='))?.slice(11);
  if (!process.argv.includes('--execute') || !/^osf_(dev|test)_[a-z0-9_-]+$/i.test(database || '') || /prod/i.test(database)) throw new Error('Pass --database=osf_dev_<name> (or osf_test_<name>) and --execute for a verified non-production target.');
  const conn = await connectMongo({ dbName: database });
  try { console.log('OSF score history backfill:', await backfillOsfScoreHistory(conn)); } finally { await conn.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
