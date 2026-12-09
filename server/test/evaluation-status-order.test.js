import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import express from 'express';
import { skip, useThrowawayDb } from '../testSupport/mongo.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { createMongoRepositories } from '../repositories/mongo/index.js';
import { APPLICATION_STATUSES } from '../applicationStatus.js';

// Metamorphic regression: reorder the real immutable vocabulary in a test-only ESM dependency.
// Exercise the actual router and real Mongo queries, without changing tracked production files.
const asModule = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const absoluteImports = (source, base, statuses) => source.replace(/from (['"])([^'"]+)\1/g, (_all, _q, path) =>
  `from '${statuses && path === './applicationStatus.js' ? statuses : path.startsWith('.') ? new URL(path, base).href : import.meta.resolve(path)}'`);
const statusUrl = new URL('../applicationStatus.js', import.meta.url);
const originalStatuses = await readFile(statusUrl, 'utf8');
const reversedStatuses = originalStatuses.replace(/export const APPLICATION_STATUSES = Object\.freeze\((\[[\s\S]*?\])\);/, 'export const APPLICATION_STATUSES = Object.freeze($1.toReversed());');
assert.notEqual(reversedStatuses, originalStatuses);
const reorderedDependency = asModule(absoluteImports(reversedStatuses, statusUrl));
const sourceUrl = new URL('../osfEvaluation.js', import.meta.url);
const { createOsfEvaluationRouter } = await import(asModule(absoluteImports(await readFile(sourceUrl, 'utf8'), sourceUrl, reorderedDependency)));
const mongo = await useThrowawayDb(), db = mongo?.db;
const repos = mongo && await createMongoRepositories(mongo);
const f = mongo && await workflowFixture(db);
const app = express();
if (mongo) app.use('/api', createOsfEvaluationRouter({ conn: mongo, governance: repos.governance,
  // Authentication is not under test in this router-factory test; real role guards have full-suite coverage.
  adminAuth: (req, _res, next) => { req.admin = { id: f.admin }; next(); },
  studentAuth: (req, _res, next) => { req.student = { student_id: f.student }; next(); },
  student: repos.student,
}));
app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
const server = createServer(app);
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/api`;
test.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); await mongo?.drop(); });
const listed = ['SUBMITTED', 'UNDER_REVIEW', 'CROSS_QUESTIONING', 'SHORTLISTED', 'NOT_SHORTLISTED', 'PENDING_COMPANY_EVALUATION', 'UNDER_COMPANY_REVIEW', 'FURTHER_DISCUSSION_REQUIRED', 'SELECTED', 'NOT_SELECTED'];
if (mongo) {
  await db.collection('applications').deleteOne({ _id: f.application });
  await db.collection('applications').insertMany(APPLICATION_STATUSES.map(status => ({ _id: `${f.application}-${status}`, challenge_id: f.challenge, student_id: `${f.student}-${status}`, status, updated_at: new Date().toISOString() })));
  await db.collection('submissions').insertMany(APPLICATION_STATUSES.map((status, i) => ({ _id: `${f.application}-sub-${i}`, application_id: `${f.application}-${status}`, submitted_at: new Date().toISOString() })));
}
const get = async path => { const res = await fetch(base + path, { headers: { cookie: f.adminCookie } }); return { status: res.status, body: await res.json() }; };

test('reordering the vocabulary never changes which delivered-work statuses appear in OSF evaluation', { skip }, async () => {
  const res = await get('/admin/evaluations?limit=100');
  assert.equal(res.status, 200); assert.equal(res.body.total, listed.length);
  assert.deepEqual(res.body.evaluations.map(a => a.status).sort(), [...listed].sort());
});

test('every explicit evaluation status filter remains valid after vocabulary reordering and pre-work statuses stay refused', { skip }, async () => {
  for (const status of APPLICATION_STATUSES) {
    const res = await get(`/admin/evaluations?status=${status}`);
    assert.equal(res.status, listed.includes(status) ? 200 : 400, status);
    if (listed.includes(status)) { assert.equal(res.body.total, 1); assert.equal(res.body.evaluations[0].status, status); }
  }
});
