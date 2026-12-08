import '../env.js';
import { pathToFileURL } from 'node:url';
import { connectMongo } from '../repositories/mongo/connect.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
import { SEAT_HOLDING_STATUSES } from '../applicationStatus.js';
import { InputError } from '../validation.js';

// Idempotent; no timestamp/revision changes on an already correct challenge.
// Accept and release also write the challenge, so a concurrent change conflicts and retries.
export async function repairAcceptedCounts(conn) {
  const g = createGovernanceRepo(conn), challenges = conn.db.collection('challenges');
  let inspected = 0, changed = 0;
  for await (const { _id } of challenges.find({}, { projection: { _id: 1 } })) {
    const didChange = await g.transaction(async opts => {
      const c = await challenges.findOne({ _id }, opts);
      if (!c) return false;
      const held = await conn.db.collection('applications').countDocuments({ challenge_id: _id, status: { $in: SEAT_HOLDING_STATUSES } }, opts);
      if (c.accepted_count === held) return false;
      const result = await challenges.updateOne({ _id, accepted_count: c.accepted_count ?? null }, { $set: { accepted_count: held } }, opts);
      if (!result.matchedCount) throw new InputError('Challenge changed during recount. Run the repair again.', 409);
      return true;
    });
    inspected++;
    if (didChange) changed++;
  }
  return { inspected, changed };
}

async function main() {
  const database = process.argv.find(a => a.startsWith('--database='))?.slice('--database='.length);
  if (!process.argv.includes('--execute') || !/^osf_(dev|test)_[a-z0-9_-]+$/i.test(database || '') || /prod/i.test(database)) {
    throw new Error('Refusing repair: pass --database=osf_dev_<name> (or osf_test_<name>) and --execute for an identified non-production target.');
  }
  const conn = await connectMongo({ dbName: database });
  try { console.log('Seat recount:', await repairAcceptedCounts(conn)); } finally { await conn.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
