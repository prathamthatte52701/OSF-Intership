import '../env.js';
import { pathToFileURL } from 'node:url';
import { connectMongo } from '../repositories/mongo/connect.js';
import { createGovernanceRepo } from '../repositories/mongo/governance.js';

export async function backfillAdminRoles(conn) {
  const g = createGovernanceRepo(conn);
  return g.transaction(async opts => {
    const result = await conn.db.collection('admin_users').updateMany({ role: { $exists: false } }, { $set: { role: 'SUPER_ADMIN' } }, opts);
    return { changed: result.modifiedCount };
  });
}
async function main() {
  const database = process.argv.find(a => a.startsWith('--database='))?.slice(11);
  if (!process.argv.includes('--execute') || !/^osf_(dev|test)_[a-z0-9_-]+$/i.test(database || '') || /prod/i.test(database)) throw new Error('Pass --database=osf_dev_<name> (or osf_test_<name>) and --execute for a verified non-production target.');
  const conn = await connectMongo({ dbName: database });
  try { console.log('Admin role backfill:', await backfillAdminRoles(conn)); } finally { await conn.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
