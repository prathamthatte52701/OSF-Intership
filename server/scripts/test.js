// One real test replica set per run, shared by Node's isolated test workers.
// Deliberately do not import env.js here: an unset process URI must not select a live .env target.
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const serverDir = fileURLToPath(new URL('..', import.meta.url));
const started = Date.now();
let replSet, child;
try {
  if (!process.env.MONGODB_URI) {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    process.env.MONGODB_URI = replSet.getUri();
    console.log('Tests: one local MongoDB replica set, separate osf_test_* database per file.');
  } else {
    console.log('Tests: using the explicitly provided MONGODB_URI; only isolated test databases.');
  }
  const supplied = process.argv.slice(2);
  const files = supplied.length ? supplied : (await readdir(new URL('../test/', import.meta.url)))
    .filter(name => name.endsWith('.test.js')).sort().map(name => `test/${name}`);
  child = spawn(process.execPath, ['--test', '--test-concurrency=3', '--test-timeout=180000', ...files], {
    cwd: serverDir, env: { ...process.env, NODE_ENV: 'test' }, stdio: 'inherit', windowsHide: true,
  });
  const interrupt = () => child.kill('SIGINT');
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);
  try {
    process.exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code, signal) => resolve(signal ? 1 : code ?? 1));
    });
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
  }
} catch (error) {
  console.error('Test database/runner failed. No fake or skipped-test fallback is used. Supply an explicit test-only MONGODB_URI if the MongoDB binary cannot be downloaded.');
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await replSet?.stop();
  console.log(`Test run wall-clock: ${Date.now() - started}ms (including database startup and cleanup).`);
}
