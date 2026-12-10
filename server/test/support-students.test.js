// Contact & Investigation Panel §3C: the student record, read only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip } from '../testSupport/mongo.js';
import { supportHarness } from '../testSupport/supportHarness.js';
import { assertNothingInternal, investigatedRecord } from '../testSupport/supportRecords.js';

test('support reads a student record with what the student can see', { skip }, async () => {
  const { db, api, support } = await supportHarness(), { cookie } = await support(), f = await investigatedRecord(db);
  await db.collection('notifications').insertMany([
    { _id: `n1-${f.student}`, role: 'student', account_id: f.student, event: 'APPLICATION_STATUS', message: 'Your work is with the company for evaluation.', destination: `/student/applications/${f.application}`, created_at: f.at(12), read_at: null },
    { _id: `n2-${f.student}`, role: 'student', account_id: 'someone-else', event: 'APPLICATION_STATUS', message: 'Not theirs.', destination: '/x', created_at: f.at(12), read_at: null },
  ]);
  const before = await db.collection('applications').findOne({ _id: f.application });
  const response = await api(`/support/students/${f.student}`, { cookie });
  assert.equal(response.status, 200, response.text);
  const { profile, account, applications } = response.body.student;
  assert.deepEqual([profile.fullName, profile.skills, profile.portfolioUrl, profile.projects.map(p => p.title)], ['Workflow Student', ['Node'], 'https://portfolio.example/p', ['Earlier project']]);
  assert.deepEqual(account, { email: `${f.account}@example.test`, accountStatus: 'ACTIVE' });
  const [a] = applications;
  assert.deepEqual([a.applicationId, a.challenge, a.company, a.status, a.statusLabel], [f.application, { id: f.challenge, title: 'Workflow challenge', state: 'RESOLVED' }, { id: f.company, name: 'Workflow Company' }, 'PENDING_COMPANY_EVALUATION', 'With the company']);
  assert.deepEqual([a.acceptedAt, a.startedAt, a.submissionId, a.submittedAt, a.submissionVersions], [f.at(2), f.at(3), f.code, f.at(5), [{ version: 1, submittedAt: f.at(5) }]]);
  assert.deepEqual([a.crossQuestions[0].questions[0].text, a.crossQuestions[0].answers.a, a.companyEvaluation.status], ['Why this design?', 'It was the simplest.', 'PENDING_COMPANY_EVALUATION']);
  assert.deepEqual(response.body.student.notifications.map(n => [n.message, n.createdAt, n.readAt]), [['Your work is with the company for evaluation.', f.at(12), null]]);
  // Nothing about assessment eligibility is stored, and no OSF evaluation detail belongs here.
  assert.equal(JSON.stringify(response.body).match(/eligib|weighted|outcome|score/i), null);
  assertNothingInternal(assert, response);
  assert.deepEqual(await db.collection('applications').findOne({ _id: f.application }), before, 'a read changes nothing');

  const missing = await api('/support/students/no-such-student', { cookie });
  assert.deepEqual([missing.status, missing.body.error, missing.body.code], [404, 'Student record not found.', 'NOT_FOUND']);
  assert.equal((await api(`/support/students/${f.student}`)).status, 401);
});
