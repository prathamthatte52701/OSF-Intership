import '../env.js';
import { pathToFileURL } from 'node:url';
import { createRepositories } from '../repositories/index.js';
import { LEGACY_APPLICATION_STATUSES } from '../applicationStatus.js';

// Idempotent: rewrites retired spellings (APPLIED) to the canonical status. A second run changes nothing.
export async function migrateApplicationStatus(db) {
  const migrated = {};
  for (const [legacy, status] of Object.entries(LEGACY_APPLICATION_STATUSES)) {
    const r = await db.collection('applications').updateMany({ status: legacy }, { $set: { status, updated_at: new Date().toISOString() } });
    migrated[legacy] = r.modifiedCount;
  }
  return migrated;
}

async function main() {
  const repos = await createRepositories();
  try { console.log('Application statuses migrated:', await migrateApplicationStatus(repos.conn.db)); } finally { await repos.conn.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
