import '../env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

test('applications repository exposes its async interface', async () => {
  const { createApplicationsRepo } = await import('../repositories/mongo/applications.js');
  const repo = createApplicationsRepo({ db: { collection: () => ({}) } });
  for (const name of ['getForStudent', 'getForCompany', 'saveDraft', 'saveSubmission', 'hasEvaluation', 'saveEvaluation']) assert.equal(typeof repo[name], 'function', name);
  assert.equal(Object.hasOwn(repo, 'apply'), false);
  assert.equal(Object.hasOwn(repo, 'markInProgress'), false);
  assert.ok(Object.values(repo).every(fn => typeof fn === 'function'));
});

// Live tests run only when MONGODB_URI is set; they use a throwaway database osf_test_<random>.
const uri = process.env.MONGODB_URI;
if (!uri) console.log('SKIP mongo-applications live tests: MONGODB_URI is not set (no connection attempted).');

test('mongo applications repository: guarded self-accept/duplicate, draft vs submit, evaluation rules, ownership', { skip: !uri && 'MONGODB_URI not set' }, async () => {
  const { connectMongo } = await import('../repositories/mongo/connect.js');
  const { createMongoRepositories } = await import('../repositories/mongo/index.js');
  const conn = await connectMongo({ uri, dbName: `osf_test_${randomBytes(6).toString('hex')}` });
  try {
    const { applications, governance } = await createMongoRepositories(conn);
    const { createWorkflowRepo } = await import('../repositories/mongo/workflow.js');
    const workflow = createWorkflowRepo(conn, governance);
    const { db } = conn;
    let now = Date.now(), ts = new Date(now).toISOString();
    await db.collection('companies').insertMany([{ _id: 'co1', company_name: 'Acme', approval_status: 'APPROVED', email: 'a@x.com' }, { _id: 'co2', company_name: 'Other', approval_status: 'APPROVED', email: 'b@x.com' }]);
    await db.collection('challenges').insertMany([
      { _id: 'ch1', company_id: 'co1', role_title: 'Dev', task_description: 'Build', is_paid: 0, application_opens_at: new Date(now - 1e6).toISOString(), application_closes_at: new Date(now + 1e6).toISOString(), individual_task_duration_days: 3, status: 'PUBLISHED', required_skills: ['go'] },
      { _id: 'ch2', company_id: 'co1', role_title: 'Old', task_description: 'x', application_opens_at: new Date(now - 2e6).toISOString(), application_closes_at: new Date(now - 1e6).toISOString(), individual_task_duration_days: 3, status: 'PUBLISHED', required_skills: [] },
    ]);
    await db.collection('challenges').updateMany({}, { $set: { overall_deadline: new Date(now + 4 * 86400000).toISOString(), candidate_count: 5, accepted_count: 0, allowed_submission_formats: ['LINK', 'TXT'] } });
    await db.collection('students').insertOne({ _id: 'st1', account_id: 'u1', full_name: 'Ada' });
    await db.collection('student_users').insertOne({ _id: 'u1', email: 'ada@example.test', email_verified: 1, account_status: 'ACTIVE' });

    await assert.rejects(workflow.accept('ch2', 'st1'), { status: 409, code: 'CHALLENGE_UNAVAILABLE' });
    await assert.rejects(workflow.accept('nope', 'st1'), { status: 409, code: 'CHALLENGE_UNAVAILABLE' });
    const created = await workflow.accept('ch1', 'st1'), appId = created._id;
    assert.equal(created.status, 'ACCEPTED');
    await assert.rejects(workflow.accept('ch1', 'st1'), { status: 409, code: 'ALREADY_ACCEPTED' });
    assert.equal(await db.collection('applications').countDocuments({ challenge_id: 'ch1', student_id: 'st1' }), 1);
    assert.equal((await db.collection('challenges').findOne({ _id: 'ch1' })).accepted_count, 1);

    assert.equal((await applications.listForStudent('st1', now, ts))[0].id, appId);
    const listed = await applications.listForChallenge('ch1', now, ts);
    assert.equal(listed.length, 1); assert.equal(listed[0].submittedAt, null); assert.equal(listed[0].isShortlisted, false);

    // Ownership: cross-company lookup is undefined (route returns 404).
    assert.ok(await applications.getForCompany(appId, 'co1'));
    assert.equal(await applications.getForCompany(appId, 'co2'), undefined);
    assert.equal(await applications.getForStudent(appId, 'other'), undefined);

    // Cannot edit until started.
    assert.equal(await applications.saveSubmission({ id: 's0', applicationId: appId, studentId: 'st1', work: { supporting_information: 'x' }, now, ts }), false);
    await workflow.start(appId, 'st1');
    now = Date.now(); ts = new Date(now).toISOString();

    // Draft does not set submitted.
    assert.equal(await applications.saveDraft({ id: 's1', applicationId: appId, work: { supporting_information: 'wip' }, ts }), true);
    assert.equal((await applications.getSubmission(appId)).submittedAt, null);
    assert.equal(await applications.getSubmission(appId, { submittedOnly: true }), null);
    assert.equal(await applications.hasSubmitted(appId), false);

    // File replacement removes the old metadata row and reports it for disk cleanup.
    const f = n => ({ fileId: `f${n}`, submissionId: `x${n}`, applicationId: appId, studentId: 'st1', storageKey: `k${n}.txt`, originalName: 'a.txt', mimeType: 'text/plain', sizeBytes: 1, now, ts });
    assert.deepEqual((await applications.saveFile(f(1))).replaced, []);
    const second = await applications.saveFile(f(2));
    assert.deepEqual(second.replaced.map(r => r.storage_key), ['k1.txt']);
    assert.equal(await applications.getFile(appId, 'f1'), undefined);
    assert.equal((await applications.getSubmissionFile(appId)).id, 'f2');

    // Submission sets submitted_at + SUBMITTED.
    assert.equal(await applications.saveSubmission({ id: 's2', applicationId: appId, studentId: 'st1', work: { project_title: 'Work', github_url: 'https://github.com/a/b', file_reference: null }, now, ts }), true);
    assert.ok((await applications.getSubmission(appId, { submittedOnly: true })).submittedAt);
    assert.equal((await applications.getSubmission(appId)).fileReference, 'f2'); // existing file kept
    assert.equal((await applications.getForStudent(appId, 'st1')).status, 'SUBMITTED');
    assert.equal(await applications.saveDraft({ id: 's3', applicationId: appId, work: { supporting_information: 'late' }, ts }), false); // drafts blocked after submit
    assert.equal(await applications.hasSubmitted(appId), true);

    // Evaluation: stored, upserted, and its existence is what blocks further edits (route checks hasEvaluation).
    assert.equal(await applications.hasEvaluation(appId), false);
    const ev = await applications.saveEvaluation({ id: 'e1', applicationId: appId, rating: 4, feedback: 'ok', isShortlisted: true, evaluatedBy: 'u', ts });
    // Legacy basic evaluations remain stored but are not exposed as published V2 scores.
    const stored=await db.collection('evaluations').findOne({application_id:appId});
    assert.equal(stored.rating,4); assert.equal(stored.is_shortlisted,1);
    assert.equal((await applications.listForStudent('st1',now,ts))[0].evaluation,null);
    assert.equal(await applications.hasEvaluation(appId), true);
    assert.equal((await applications.listForChallenge('ch1', now, ts))[0].isShortlisted, true);
  } finally {
    await conn.db.dropDatabase();
    await conn.client.close();
  }
});
