import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
import { defaultOsfScore } from '../testSupport/osfScore.js';

// §3 Module 2, §5 "Feedback needs an explicit Publish action" — this is the single most important
// thing Item 3 must get right: a draft must never be visible to the student before publish.
const { db, api, admin } = await adminHarness();
const FEEDBACK = 'Clear write-up and solid tests. Consider adding input validation next time.';

async function submitted() {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: frdWork })).status, 200);
  return f;
}
const save = (f, feedback, cookie) => api(`/admin/evaluations/${f.application}`, { method: 'PUT', cookie: cookie ?? f.adminCookie, body: defaultOsfScore([8, 7, 9], { studentFeedback: feedback }) });
const studentRead = (f, cookie) => api(`/student/applications/${f.application}/feedback`, { cookie: cookie ?? f.studentCookie });
const publish = (f, cookie) => api(`/admin/evaluations/${f.application}/feedback/publish`, { method: 'POST', cookie: cookie ?? f.adminCookie });

test('mandatory: a saved draft is never visible to the student; publishing is the only way they see it', async () => {
  const f = await submitted(), boss = await admin();
  const before = await studentRead(f);
  assert.equal(before.status, 200); assert.equal(before.body.published, false); assert.equal(before.body.feedback, null);
  const saved = await save(f, FEEDBACK, boss.cookie);
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.body.evaluation.studentFeedback, FEEDBACK);
  assert.equal(saved.body.evaluation.studentFeedbackPublished, false);
  const stillHidden = await studentRead(f);
  assert.equal(stillHidden.body.published, false, 'draft must never be visible to the student');
  assert.equal(stillHidden.body.feedback, null);
  const pub = await publish(f, boss.cookie);
  assert.equal(pub.status, 200, pub.text);
  assert.equal(pub.body.evaluation.studentFeedbackPublished, true);
  assert.ok(pub.body.evaluation.studentFeedbackPublishedAt);
  const after = await studentRead(f);
  assert.equal(after.status, 200); assert.equal(after.body.published, true); assert.equal(after.body.feedback, FEEDBACK);
  assert.ok(after.body.publishedAt);
});

test('validation: feedback over 5000 characters is rejected; publishing with no saved evaluation is refused', async () => {
  const f = await submitted(), boss = await admin();
  assert.equal((await save(f, 'x'.repeat(5001), boss.cookie)).status, 400);
  assert.equal(await db.collection('osf_evaluations').countDocuments({ application_id: f.application }), 0);
  assert.equal((await publish(f, boss.cookie)).status, 409, 'nothing saved yet');
  assert.equal((await save(f, '', boss.cookie)).status, 200, 'empty feedback is a valid draft');
});

test('publish is scoped by evaluator visibility, denied to other roles, and audited with old/new state', async () => {
  const f = await submitted(), other = await admin('EVALUATOR'), mine = await admin('EVALUATOR'), boss = await admin();
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { assigned_evaluator_id: mine.id } });
  assert.equal((await save(f, FEEDBACK, mine.cookie)).status, 200);
  assert.equal((await publish(f, other.cookie)).status, 404, 'hidden from an evaluator not assigned to this one');
  assert.equal((await publish(f, f.companyCookie)).status, 403);
  assert.equal((await publish(f, f.studentCookie)).status, 403);
  assert.equal((await publish(f, '')).status, 401);
  assert.equal((await studentRead(f)).body.published, false);
  const res = await publish(f, mine.cookie);
  assert.equal(res.status, 200);
  const audit = await db.collection('audit_logs').findOne({ action: 'osf_evaluation.feedback_publish', resource_id: f.application });
  assert.deepEqual(audit.previous_value, { studentFeedbackPublished: false });
  assert.deepEqual(audit.new_value, { studentFeedbackPublished: true });
  assert.ok(!JSON.stringify(audit).includes(FEEDBACK), 'the feedback text itself is not copied into the audit trail');
});

test('each saved revision retains the feedback text and publish state as of that save; unpublishing is not offered', async () => {
  const f = await submitted(), boss = await admin();
  await save(f, 'First draft.', boss.cookie);
  assert.equal((await publish(f, boss.cookie)).status, 200);
  await save(f, 'Revised after publishing.', boss.cookie);
  const history = await db.collection('osf_score_revisions').find({ application_id: f.application }).sort({ revision: 1 }).toArray();
  assert.equal(history.length, 2);
  assert.deepEqual([history[0].student_feedback, history[0].student_feedback_published], ['First draft.', false]);
  assert.deepEqual([history[1].student_feedback, history[1].student_feedback_published], ['Revised after publishing.', true]);
  assert.equal((await studentRead(f)).body.feedback, 'Revised after publishing.', 'still published; no unpublish route exists');
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../osfEvaluation.js', import.meta.url), 'utf8');
  assert.equal(source.match(/r\.(get|post|put|delete)\(\s*['"][^'"]*feedback[^'"]*['"]/g)?.length, 2, 'exactly the publish route and the student read route; no unpublish route');
});

test('feedback never reaches a company-facing route', async () => {
  const f = await submitted(), boss = await admin();
  await save(f, FEEDBACK, boss.cookie);
  await publish(f, boss.cookie);
  for (const path of [`/company/challenges/${f.challenge}/applications`, `/company/applications/${f.application}`, `/company/applications/${f.application}/submission`, `/company/applications/${f.application}/evaluation`]) {
    const res = await api(path, { cookie: f.companyCookie });
    assert.doesNotMatch(res.text, new RegExp(FEEDBACK.slice(0, 20)), path);
  }
});
