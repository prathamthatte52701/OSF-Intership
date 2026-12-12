// Contact & Investigation Panel §3E and §3F: challenge, submission, evaluation and history, read only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip } from '../testSupport/mongo.js';
import { supportHarness } from '../testSupport/supportHarness.js';
import { assertNothingInternal, investigatedRecord } from '../testSupport/supportRecords.js';

test('support reads challenges, submissions, evaluations and history without internal text', { skip }, async t => {
  const { db, api, support } = await supportHarness(), { cookie } = await support(), f = await investigatedRecord(db);
  const get = async (path, status = 200) => {
    const response = await api(path, { cookie });
    assert.equal(response.status, status, `${path}: ${response.text}`);
    assertNothingInternal(assert, response);
    return response.body;
  };
  const key = `${'cd'.repeat(16)}.txt`, { writeFile, mkdir } = await import('node:fs/promises');
  await mkdir(new URL('../uploads/', import.meta.url), { recursive: true });
  await writeFile(new URL(`../uploads/${key}`, import.meta.url), 'the submitted document');
  t.after(async () => (await import('../platform.js')).removeUpload(key));
  await db.collection('submission_files').insertOne({ _id: `file-${f.application}`, application_id: f.application, storage_key: key, original_name: 'report.txt', mime_type: 'text/plain', size_bytes: 22, created_at: f.at(5) });
  await db.collection('submissions').updateOne({ application_id: f.application }, { $set: { file_reference: `file-${f.application}` } });
  const entry = (n, action, actor_role, actor_id, previous_value, new_value) => ({ _id: `log-${n}-${f.application}`, action, actor_role, actor_id, resource_id: f.application, created_at: f.at(n), previous_value, new_value });
  await db.collection('audit_logs').insertMany([
    entry(6, 'application.status', 'admin', f.admin, { status: 'SUBMITTED', status_changed_at: f.at(5) }, { status: 'UNDER_REVIEW', status_changed_at: f.at(6) }),
    entry(9, 'osf_evaluation.save', 'admin', f.admin, null, { total: 80, outcome: 'RECOMMEND_SHORTLIST', internal_notes: 'SENTINEL-INTERNAL-NOTE' }),
    entry(10, 'shortlist.rank_override', 'admin', f.admin, null, { rank: 2, reason: 'SENTINEL-OVERRIDE-REASON', by: f.admin }),
    entry(13, 'support.view.submission', 'support', 'someone', null, null),
  ]);

  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { domain: 'Software', expected_deliverables: 'Source and a demo.' } });
  const challenge = await get(`/support/challenges/${f.challenge}`);
  assert.deepEqual([challenge.challenge.roleTitle, challenge.challenge.taskDescription, challenge.challenge.requiredSkills, challenge.challenge.status], ['Workflow challenge', 'Build and document a useful application.', ['Node'], 'PUBLISHED']);
  assert.deepEqual([challenge.challenge.domain, challenge.challenge.expectedDeliverables], ['Software', 'Source and a demo.']);
  assert.ok(Date.parse(challenge.challenge.overallDeadline));
  assert.deepEqual(challenge.students, [{ applicationId: f.application, student: { id: f.student, name: 'Workflow Student' }, status: 'PENDING_COMPANY_EVALUATION', submissionId: f.code }]);

  const submission = await get(`/support/submissions/${f.code.toLowerCase()}`);
  assert.deepEqual([submission.submissionId, submission.applicationId, submission.status, submission.student.id, submission.challenge.id, submission.company.id], [f.code, f.application, 'PENDING_COMPANY_EVALUATION', f.student, f.challenge, f.company]);
  assert.deepEqual([submission.submission.projectTitle, submission.submission.githubUrl, submission.submission.deployedUrl, submission.submission.submittedAt], ['Submitted project', 'https://github.com/example/repo', 'https://live.example/app', f.at(5)]);
  assert.ok('individualContribution' in submission.submission);
  assert.deepEqual([submission.file.name, submission.versions.map(v => v.version)], ['report.txt', [1]]);
  assert.deepEqual((await get(`/support/submissions/${f.application}`)).submissionId, f.code, 'the application ID names the same record');
  const file = await api(`/support/submissions/${f.code}/file`, { cookie });
  assert.deepEqual([file.status, file.text], [200, 'the submitted document']);

  const evaluation = await get(`/support/submissions/${f.code}/evaluation`);
  assert.deepEqual([evaluation.status, evaluation.evaluation.total, evaluation.evaluation.outcome, evaluation.evaluation.scores.map(s => s.marks), evaluation.evaluation.studentFeedback], ['PENDING_COMPANY_EVALUATION', 80, 'RECOMMEND_SHORTLIST', [8, 7, 9], null]);
  assert.deepEqual([evaluation.evaluation.studentFeedbackState, evaluation.evaluation.studentFeedbackPublishedAt, evaluation.scoreHistory[0].studentFeedbackState], ['DRAFT_NOT_PUBLISHED', null, 'DRAFT_NOT_PUBLISHED']);
  // The three states, and the draft stays hidden in the first.
  const states = async set => { await db.collection('osf_evaluations').updateOne({ application_id: f.application }, { $set: set }); await db.collection('osf_score_revisions').updateOne({ application_id: f.application }, { $set: set }); const body = await get(`/support/submissions/${f.code}/evaluation`); return [body.evaluation.studentFeedbackState, body.evaluation.studentFeedback, body.evaluation.studentFeedbackPublishedAt, body.scoreHistory[0].studentFeedbackState]; };
  assert.deepEqual(await states({ student_feedback: '' }), ['NOT_WRITTEN', null, null, 'NOT_WRITTEN']);
  assert.deepEqual(await states({ student_feedback: 'Shared with the student.', student_feedback_published: true, student_feedback_published_at: f.at(11) }), ['PUBLISHED', 'Shared with the student.', f.at(11), 'PUBLISHED']);
  await states({ student_feedback: 'SENTINEL-DRAFT-FEEDBACK', student_feedback_published: false, student_feedback_published_at: null });
  assert.deepEqual([evaluation.evaluation.studentFeedback, evaluation.evaluation.studentFeedbackPublishedAt], [null, null]);
  assert.deepEqual([evaluation.assignedEvaluator.id, evaluation.evaluation.evaluatedAt, evaluation.statusChangedAt, evaluation.scoreHistory.length], [f.admin, f.at(9), f.at(12), 1]);
  assert.deepEqual([evaluation.crossQuestions[0].answers.a, evaluation.shortlist, evaluation.companyEvaluation.status], ['It was the simplest.', { outcome: 'SHORTLISTED', rank: 2 }, 'PENDING_COMPANY_EVALUATION']);

  const history = await get(`/support/submissions/${f.code}/history`);
  assert.deepEqual(history.entries.map(e => [e.action, e.actorRole, e.at]), [['application.status', 'admin', f.at(6)], ['osf_evaluation.save', 'admin', f.at(9)], ['shortlist.rank_override', 'admin', f.at(10)]]);
  assert.deepEqual([history.entries[0].previousValue, history.entries[0].newValue.status, history.entries[0].adminRole, history.entries[2].newValue], [{ status: 'SUBMITTED', statusChangedAt: f.at(5) }, 'UNDER_REVIEW', 'SUPER_ADMIN', { rank: 2 }]);

  // History does not need submitted work, and challenge and account status changes are listed with their records.
  await db.collection('applications').insertOne({ _id: `idle-${f.application}`, challenge_id: f.challenge, student_id: 'idle-student', status: 'EXPIRED' });
  await db.collection('audit_logs').insertOne({ _id: `idle-log-${f.application}`, action: 'application.status', actor_role: 'system', actor_id: 'deadline', resource_id: `idle-${f.application}`, created_at: f.at(4), previous_value: { status: 'IN_PROGRESS' }, new_value: { status: 'EXPIRED' } });
  const idle = await get(`/support/submissions/idle-${f.application}/history`);
  assert.deepEqual([idle.submissionId, idle.entries.map(e => [e.actorRole, e.newValue.status])], [null, [['system', 'EXPIRED']]]);
  await db.collection('audit_logs').insertMany([['student.status', f.account, 'SUSPENDED'], ['challenge.admin_close', f.challenge, 'CLOSED']].map(([action, resource_id, status]) =>
    ({ _id: `${action}-${resource_id}`, action, actor_role: 'admin', actor_id: f.admin, resource_id, created_at: f.at(14), new_value: { status } })));
  assert.deepEqual((await get(`/support/students/${f.student}`)).student.accountHistory.map(e => [e.action, e.adminRole]), [['student.status', 'SUPER_ADMIN']]);
  assert.deepEqual((await get(`/support/challenges/${f.challenge}`)).history.map(e => e.newValue.status), ['CLOSED']);

  // A draft archived without ever being published stays restricted everywhere; one that was published does not.
  await db.collection('challenges').insertMany([
    { _id: 'binned', company_id: f.company, role_title: 'Binned draft', status: 'ARCHIVED', status_revision: 1 },
    { _id: 'retired', company_id: f.company, role_title: 'Retired challenge', status: 'ARCHIVED', status_revision: 2 },
  ]);
  assert.equal((await get('/support/challenges/binned', 403)).code, 'RESTRICTED');
  assert.equal((await get('/support/challenges/retired')).challenge.roleTitle, 'Retired challenge');
  assert.deepEqual((await get('/support/search?q=Binned')).results.challenges, []);
  assert.deepEqual((await get(`/support/companies/${f.company}`)).company.publishedChallenges.map(c => c.roleTitle).sort(), ['Retired challenge', 'Workflow challenge']);

  // Missing and restricted records are told apart.
  await db.collection('challenges').insertOne({ _id: 'draft-two', company_id: f.company, role_title: 'Hidden draft', status: 'DRAFT' });
  assert.equal((await get('/support/challenges/draft-two', 403)).code, 'RESTRICTED');
  assert.equal((await get('/support/challenges/nothing', 404)).code, 'NOT_FOUND');
  for (const tail of ['', '/file', '/evaluation', '/history']) assert.equal((await get(`/support/submissions/OSF-NOTHING${tail}`, 404)).error, 'Submission record not found.');
  await db.collection('submissions').updateOne({ application_id: f.application }, { $set: { submitted_at: null } });
  await get(`/support/submissions/${f.code}`, 404);
});
