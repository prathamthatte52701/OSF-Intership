// Contact & Investigation Panel §3G: the investigation view. Each seeded case produces exactly its own finding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip } from '../testSupport/mongo.js';
import { supportHarness } from '../testSupport/supportHarness.js';
import { assertNothingInternal, investigatedRecord } from '../testSupport/supportRecords.js';

test('the investigation view assembles the records and reports only what stored data proves', { skip }, async () => {
  const { db, api, support } = await supportHarness(), { cookie } = await support();
  let n = 0;
  async function seeded(change = () => {}, { keepDraft, ...links } = {}) {
    const f = await investigatedRecord(db), id = `case-${n++}`;
    // The shared record carries an unpublished draft; the cases that are not about it start without one.
    if (!keepDraft) await db.collection('osf_evaluations').updateOne({ application_id: f.application }, { $set: { student_feedback: '' } });
    await change(f);
    await db.collection('contact_requests').insertOne({ _id: id, requester_type: 'STUDENT', requester_id: f.account, requester_name: 'Workflow Student', requester_email: `${f.account}@example.test`,
      subject: 'What happened to my work?', description: 'Please check.', student_id: f.student, company_id: f.company, challenge_id: f.challenge, submission_id: f.code, attachments: [], created_at: f.at(20), ...links });
    const response = await api(`/support/investigations/${id}`, { cookie });
    assert.equal(response.status, 200, response.text);
    assertNothingInternal(assert, response);
    return { f, id, body: response.body, text: response.text };
  }
  const codes = result => result.body.findings.map(x => `${x.type}/${x.code}`);
  const app = (f, update) => db.collection('applications').updateOne({ _id: f.application }, update);

  // A sound record: everything is there, each part says where it came from, and nothing is wrong.
  const clean = await seeded(f => db.collection('notifications').insertOne({ _id: `note-${f.application}`, role: 'student', account_id: f.student, event: 'APPLICATION_STATUS', message: 'Questions to answer.', destination: `/student/applications/${f.application}`, created_at: f.at(7), read_at: null }));
  assert.deepEqual(clean.body.timeline.filter(e => e.event === 'notification').map(e => [e.at, e.detail.message, e.source.type]), [[clean.f.at(7), 'Questions to answer.', 'notification']]);
  assert.deepEqual(codes(clean), []);
  for (const [name, type] of [['requester', 'contact_request'], ['student', 'student'], ['company', 'company'], ['challenge', 'challenge'], ['application', 'application'], ['submission', 'submission'], ['evaluation', 'osf_evaluation']]) {
    const part = clean.body[name];
    assert.equal(part.source.type, type, name);
    assert.ok(part.source.id, name);
    assert.ok(Number.isFinite(Date.parse(part.source.timestamp)), name);
  }
  assert.ok(clean.body.timeline.every(e => e.source.type && e.source.id && e.at));
  assert.deepEqual(clean.body.timeline.map(e => e.at), clean.body.timeline.map(e => e.at).toSorted());
  assert.deepEqual([clean.body.followUp.stage, clean.body.followUp.owner, clean.body.followUp.adminRoles], ['COMPANY_STAGE', 'OSF', ['OSF_ADMIN', 'SUPER_ADMIN']]);
  assert.doesNotMatch(clean.text, /allowedStatuses|"actions"|"fix|"editable":true|"evaluable"/);
  assert.equal((await api(`/support/investigations/${clean.id}`, { method: 'POST', cookie, body: {} })).status, 403);

  const dangling = await seeded(() => {}, { company_id: 'deleted-company' });
  assert.deepEqual(codes(dangling), ['MISSING_LINK/LINKED_RECORD_NOT_FOUND']);
  assert.equal(dangling.body.findings[0].record.id, dangling.id);

  const contradiction = await seeded(f => app(f, { $set: { status: 'SELECTED' } }));
  assert.deepEqual(codes(contradiction), ['INCONSISTENT_STATUS/STATUS_HISTORY_MISMATCH']);

  const skipped = await seeded(f => app(f, { $set: { status_history: [{ from: 'SUBMITTED', to: 'UNDER_REVIEW', at: f.at(6), by: 'admin' }] } }));
  assert.deepEqual(codes(skipped), ['INCONSISTENT_STATUS/COMPANY_STAGE_WITHOUT_SHORTLIST']);

  const overdue = await seeded(f => db.collection('cross_questions').insertOne({ _id: `q2-${f.application}`, application_id: f.application, student_id: f.student, round: 2, questions: [], response_deadline: f.at(10), answers: {}, submitted_at: null, created_at: f.at(9) }));
  assert.deepEqual(codes(overdue), ['EXPIRED_DEADLINE/CROSS_QUESTIONS_UNANSWERED']);
  assert.equal(overdue.body.findings[0].timestamp, overdue.f.at(10));

  const incomplete = await seeded(f => db.collection('submissions').updateOne({ application_id: f.application }, { $set: { approach: null } }));
  assert.deepEqual(codes(incomplete), ['INCOMPLETE_RECORD/SUBMISSION_FIELDS_MISSING']);
  assert.match(incomplete.body.findings[0].explanation, /approach/);

  // Feedback written but not published is a finding; its text is still withheld.
  const draft = await seeded(() => {}, { keepDraft: true });
  assert.deepEqual(codes(draft), ['INCOMPLETE_RECORD/DRAFT_NOT_PUBLISHED']);
  assert.deepEqual([draft.body.findings[0].record, draft.body.findings[0].timestamp, draft.body.evaluation.data.evaluation.studentFeedbackState], [{ type: 'osf_evaluation', id: draft.f.application }, draft.f.at(9), 'DRAFT_NOT_PUBLISHED']);

  const unscored = await seeded(f => db.collection('osf_evaluations').deleteOne({ application_id: f.application }));
  assert.deepEqual(codes(unscored), ['MISSING_LINK/SUBMISSION_WITHOUT_EVALUATION']);
  assert.equal(unscored.body.evaluation, null);

  // No submission: past the challenge deadline that is the finding, before it the work is simply not there yet.
  const working = async f => {
    await db.collection('submissions').deleteOne({ application_id: f.application });
    await db.collection('osf_evaluations').deleteOne({ application_id: f.application });
    await db.collection('cross_questions').deleteMany({ application_id: f.application });
    await app(f, { $set: { status: 'IN_PROGRESS', status_history: [{ from: 'ACCEPTED', to: 'IN_PROGRESS', at: f.at(3), by: 'student' }] } });
  };
  const open = await seeded(working, { submission_id: null });
  assert.deepEqual(codes(open), ['MISSING_LINK/APPLICATION_WITHOUT_SUBMISSION']);
  assert.deepEqual([open.body.submission, open.body.followUp.stage, open.body.followUp.owner], [null, 'STUDENT_WORK', 'STUDENT']);
  const late = await seeded(async f => { await working(f); await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { overall_deadline: f.at(4) } }); }, { submission_id: null });
  assert.deepEqual(codes(late), ['EXPIRED_DEADLINE/DEADLINE_PASSED_WITHOUT_SUBMISSION']);

  // The student's own task deadline counts, and a suspended challenge's deadlines are frozen.
  const ownDeadline = async f => { await working(f); await app(f, { $set: { individual_deadline: f.at(4) } }); };
  const missed = await seeded(ownDeadline, { submission_id: null });
  assert.deepEqual(codes(missed), ['EXPIRED_DEADLINE/DEADLINE_PASSED_WITHOUT_SUBMISSION']);
  assert.deepEqual([missed.body.findings[0].timestamp, missed.body.followUp.stage, missed.body.followUp.owner], [missed.f.at(4), 'CLOSED', 'OSF']);
  const frozen = await seeded(async f => { await ownDeadline(f); await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { status: 'SUSPENDED' } }); }, { submission_id: null });
  assert.deepEqual([codes(frozen), frozen.body.followUp.stage], [['MISSING_LINK/APPLICATION_WITHOUT_SUBMISSION'], 'STUDENT_WORK']);

  // A named challenge that is not the submission's is reported, and the view stays on the submission's records.
  const mixed = await seeded(f => db.collection('challenges').insertOne({ _id: `other-${f.application}`, company_id: f.company, role_title: 'Another challenge', status: 'PUBLISHED' }));
  await db.collection('contact_requests').updateOne({ _id: mixed.id }, { $set: { challenge_id: `other-${mixed.f.application}` } });
  const disagreeing = (await api(`/support/investigations/${mixed.id}`, { cookie })).body;
  assert.deepEqual([disagreeing.findings.map(x => x.code), disagreeing.challenge.source.id, disagreeing.application.source.id], [['REQUEST_LINKS_DISAGREE'], mixed.f.challenge, mixed.f.application]);

  // A round OSF ended before its deadline is not an unanswered deadline.
  const closed = await seeded(f => db.collection('cross_questions').insertOne({ _id: `q3-${f.application}`, application_id: f.application, student_id: f.student, round: 2, questions: [], response_deadline: f.at(15), answers: {}, submitted_at: null, created_at: f.at(9) }));
  assert.deepEqual(codes(closed), []);

  // A request that names no work shows the requester and says there is nothing to place it by.
  const general = await seeded(() => {}, { student_id: null, company_id: null, challenge_id: null, submission_id: null });
  assert.deepEqual([codes(general), general.body.application, general.body.followUp.stage], [[], null, 'UNDETERMINED']);
  assert.equal(general.body.student.data.profile.fullName, 'Workflow Student');

  assert.equal((await api('/support/investigations/unknown', { cookie })).status, 404);
  assert.equal((await api(`/support/investigations/${clean.id}`)).status, 401);
});
