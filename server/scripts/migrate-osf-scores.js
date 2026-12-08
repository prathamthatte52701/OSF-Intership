import '../env.js';
import { pathToFileURL } from 'node:url';
import { connectMongo } from '../repositories/mongo/connect.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';
import { upgradeLegacyOsfScore } from '../osfScores.js';

export async function migrateOsfScores(conn) {
  const g = createGovernanceRepo(conn); let changed = 0;
  for await (const row of conn.db.collection('osf_evaluations').find({ score_schema_version: { $exists: false } }, { projection: { _id: 1 } })) {
    changed += await g.transaction(async opts => {
      const old = await conn.db.collection('osf_evaluations').findOne({ _id: row._id }, opts);
      if (!old || old.score_schema_version === 2) return 0;
      await upgradeLegacyOsfScore(conn.db, row._id, opts); return 1;
    });
  }
  return { changed };
}
async function main() {
  const database = process.argv.find(a => a.startsWith('--database='))?.slice(11);
  if (!process.argv.includes('--execute') || !/^osf_(dev|test)_[a-z0-9_-]+$/i.test(database || '') || /prod/i.test(database)) throw new Error('Pass --database=osf_dev_<name> (or osf_test_<name>) and --execute for a verified non-production target.');
  const conn = await connectMongo({ dbName: database });
  try { console.log('OSF scores migrated:', await migrateOsfScores(conn)); } finally { await conn.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
