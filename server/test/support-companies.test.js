// Contact & Investigation Panel §3D: the company record, read only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip } from '../testSupport/mongo.js';
import { supportHarness } from '../testSupport/supportHarness.js';
import { assertNothingInternal, investigatedRecord } from '../testSupport/supportRecords.js';

test('support reads a company record without gaining any student private data', { skip }, async () => {
  const { db, api, support } = await supportHarness(), { cookie } = await support(), f = await investigatedRecord(db);
  await db.collection('students').updateOne({ _id: f.student }, { $set: { college: 'SENTINEL-COLLEGE', location: 'SENTINEL-LOCATION', resume_reference: 'https://resume.example/SENTINEL' } });
  await db.collection('companies').updateOne({ _id: f.company }, { $set: { contact_name: 'Asha Representative', designation: 'Founder', approval_reason: '', approval_changed_at: f.at(1) } });
  await db.collection('approval_history').insertOne({ _id: `h-${f.company}`, company_id: f.company, actor_id: f.admin, actor_role: 'admin', previous_status: 'UNDER_REVIEW', new_status: 'APPROVED', reason: '', created_at: f.at(1) });
  await db.collection('challenges').insertOne({ _id: 'draft-one', company_id: f.company, role_title: 'SENTINEL-DRAFT-TITLE', status: 'DRAFT', created_at: f.at(2) });
  await db.collection('evaluations').insertOne({ _id: 'ev-1', application_id: f.application, challenge_id: f.challenge, company_id: f.company, scores: [], weighted_total: 70, feedback: 'Published company feedback.', internal_notes: 'SENTINEL-INTERNAL-NOTE', publication_status: 'PUBLISHED', evaluated_at: f.at(13) });
  await db.collection('private_data_requests').insertOne({ _id: 'pr-1', company_id: f.company, company_name: 'Workflow Company', student_id: f.student, fields: ['college', 'resumeReference'], reason: 'Hiring paperwork.', status: 'APPROVED', history: [{ status: 'APPROVED', actor_role: 'admin', actor_id: f.admin, at: f.at(14) }], created_at: f.at(13) });
  await db.collection('private_data_grants').insertOne({ _id: 'pr-1', request_id: 'pr-1', student_id: f.student, company_id: f.company, fields: ['college', 'resumeReference'], active: true });

  await db.collection('notifications').insertOne({ _id: `n-${f.company}`, role: 'company', account_id: f.company, event: 'APPROVAL', message: 'Company status: APPROVED', destination: '/dashboard/approval', created_at: f.at(1), read_at: f.at(2) });
  const response = await api(`/support/companies/${f.company}`, { cookie });
  assert.equal(response.status, 200, response.text);
  const company = response.body.company;
  assert.deepEqual(company.notifications.map(n => [n.message, n.readAt]), [['Company status: APPROVED', f.at(2)]]);
  assert.deepEqual([company.profile.companyName, company.profile.contactName, company.profile.designation, company.profile.approvalStatus], ['Workflow Company', 'Asha Representative', 'Founder', 'APPROVED']);
  assert.deepEqual([company.approval.status, company.approval.history], ['APPROVED', [{ previousStatus: 'UNDER_REVIEW', newStatus: 'APPROVED', reason: '', actorRole: 'admin', createdAt: f.at(1) }]]);
  assert.deepEqual(company.publishedChallenges.map(c => c.roleTitle), ['Workflow challenge']);
  const [applicant] = company.applicants;
  assert.deepEqual([applicant.student, applicant.forwarded, applicant.companyEvaluation.status, applicant.submittedFeedback.feedback],
    [{ id: f.student, name: 'Workflow Student' }, true, 'PENDING_COMPANY_EVALUATION', 'Published company feedback.']);
  const [request] = company.privateDataRequests;
  assert.deepEqual([request.status, request.fields, request.history[0].status], ['APPROVED', ['college', 'resumeReference'], 'APPROVED']);
  // The decision is shown; the released values and the student's contact details are not.
  for (const secret of ['SENTINEL-COLLEGE', 'SENTINEL-LOCATION', 'resume.example', `${f.account}@example.test`, 'SENTINEL-DRAFT-TITLE']) assert.equal(response.text.includes(secret), false, secret);
  assertNothingInternal(assert, response);

  // A company that never verified its email has no login row and still reads.
  await db.collection('companies').insertOne({ _id: 'unverified', company_name: 'Unverified Co', email: 'unverified@example.test' });
  const unverified = (await api('/support/companies/unverified', { cookie })).body.company;
  assert.deepEqual([unverified.profile.emailVerified, unverified.approval.status, unverified.applicants], [0, 'PENDING_APPROVAL', []]);
  const missing = await api('/support/companies/no-such-company', { cookie });
  assert.deepEqual([missing.status, missing.body.error], [404, 'Company record not found.']);
});
