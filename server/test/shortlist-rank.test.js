import test from 'node:test';
import assert from 'node:assert/strict';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { frdWork } from '../testSupport/frdWork.js';
import { defaultOsfScore } from '../testSupport/osfScore.js';

// §3 Scoring "evaluators can still override the rank with a written reason"; §5 Top 10 board
// "Ranked list... total score, flags and notes; selected column limited to 10."
const { db, api, admin } = await adminHarness();
const score = (f, marks, cookie) => api(`/admin/evaluations/${f.application}`, { method: 'PUT', cookie: cookie ?? f.adminCookie, body: defaultOsfScore(marks) });
const board = (f, cookie) => api(`/admin/challenges/${f.challenge}/shortlist`, { cookie: cookie ?? f.adminCookie });
const override = (f, rank, reason, cookie) => api(`/admin/evaluations/${f.application}/rank-override`, { method: 'PUT', cookie: cookie ?? f.adminCookie, body: { rank, reason } });
const decide = (f, body, cookie) => api(`/admin/challenges/${f.challenge}/shortlist`, { method: 'POST', cookie: cookie ?? f.adminCookie, body });

async function underReview(marks) {
  const f = await workflowFixture(db);
  assert.equal((await api(`/student/applications/${f.application}/start`, { method: 'POST', cookie: f.studentCookie })).status, 200);
  assert.equal((await api(`/student/applications/${f.application}/submission`, { method: 'PUT', cookie: f.studentCookie, body: frdWork })).status, 200);
  assert.equal((await api(`/admin/evaluations/${f.application}/open`, { method: 'POST', cookie: f.adminCookie })).status, 200);
  if (marks) assert.equal((await score(f, marks)).status, 200);
  return f;
}
async function sameChallengeCandidate(base, marks) {
  const f = await underReview();
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { challenge_id: base.challenge } });
  if (marks) assert.equal((await score(f, marks, base.adminCookie)).status, 200);
  return f.application;
}

test('candidates are ranked by score, ties share a rank, unscored candidates have no computed rank', async () => {
  const f = await underReview([9, 9, 9]);
  const second = await sameChallengeCandidate(f, [8, 8, 8]);
  const tie = await sameChallengeCandidate(f, [8, 8, 8]);
  const unscored = await sameChallengeCandidate(f);
  const res = await board(f);
  assert.equal(res.status, 200, res.text);
  const byId = Object.fromEntries(res.body.candidates.map(c => [c.id, c]));
  assert.equal(byId[f.application].rank, 1);
  assert.equal(byId[second].rank, 2);
  assert.equal(byId[tie].rank, 2, 'ties share a rank');
  assert.equal(byId[unscored].rank, null);
  const order = res.body.candidates.map(c => c.id);
  assert.ok(order.indexOf(unscored) > order.indexOf(second), 'unscored sorts after scored');
});

test('a rank override takes precedence over the computed rank, with a mandatory written reason', async () => {
  const f = await underReview([9, 9, 9]);
  const second = await sameChallengeCandidate(f, [8, 8, 8]);
  for (const body of [{ rank: 0, reason: 'x' }, { rank: 1.5, reason: 'x' }, { rank: 1 }, { rank: 1, reason: '' }, { rank: 1, reason: 'x'.repeat(1001) }]) {
    const res = await api(`/admin/evaluations/${second}/rank-override`, { method: 'PUT', cookie: f.adminCookie, body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  const res = await override({ application: second, adminCookie: f.adminCookie }, 1, 'Exceptional written communication, promoting ahead of the raw score.');
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.rankOverride.rank, 1);
  const list = await board(f);
  const byId = Object.fromEntries(list.body.candidates.map(c => [c.id, c]));
  assert.equal(byId[second].rank, 1, 'override wins over the computed rank');
  assert.equal(byId[f.application].rank, 1, 'the untouched top scorer keeps its own computed rank, now tied');
  const audit = await db.collection('audit_logs').findOne({ action: 'shortlist.rank_override', resource_id: second });
  assert.equal(audit.previous_value, null);
  assert.equal(audit.new_value.rank, 1);
});

test('the override is open to any evaluator who can see the submission, scoped by visibility; the Top 10 decision itself stays Admin+', async () => {
  const f = await underReview([9, 9, 9]), mine = await admin('EVALUATOR'), other = await admin('EVALUATOR');
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { assigned_evaluator_id: mine.id } });
  assert.equal((await override(f, 1, 'My own evaluation says otherwise.', other.cookie)).status, 404, 'hidden from an unassigned evaluator');
  assert.equal((await override(f, 1, 'My own evaluation says otherwise.', mine.cookie)).status, 200, 'the assigned evaluator may override');
  assert.equal((await decide(f, { shortlisted: [f.application] }, mine.cookie)).status, 403, 'an Evaluator still cannot confirm the Top 10');
  assert.equal((await decide(f, { shortlisted: [f.application] }, '')).status, 401);
});

test('confirm-and-forward: the full top-N plus the rest of the open set produces exactly the right statuses and touches nothing else', async () => {
  const f = await underReview([9, 9, 9]);
  const second = await sameChallengeCandidate(f, [8, 8, 8]);
  const third = await sameChallengeCandidate(f, [7, 7, 7]);
  const fourth = await sameChallengeCandidate(f, [6, 6, 6]);
  const other = await underReview([5, 5, 5]);
  await db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { shortlist_size: 2 } });
  const countBefore = async id => db.collection('notifications').countDocuments({ event: 'APPLICATION_STATUS', resource_id: { $regex: `^${id}:` } });
  const before = Object.fromEntries(await Promise.all([f.application, second, third, fourth].map(async id => [id, await countBefore(id)])));
  const otherBefore = await db.collection('notifications').countDocuments({ account_id: other.student, event: 'APPLICATION_STATUS' });
  const res = await decide(f, { shortlisted: [f.application, second], notShortlisted: [third, fourth] });
  assert.equal(res.status, 200, res.text);
  const rows = await db.collection('applications').find({ _id: { $in: [f.application, second, third, fourth, other.application] } }).toArray();
  const byId = Object.fromEntries(rows.map(r => [r._id, r.status]));
  assert.deepEqual(byId, { [f.application]: 'SHORTLISTED', [second]: 'SHORTLISTED', [third]: 'NOT_SHORTLISTED', [fourth]: 'NOT_SHORTLISTED', [other.application]: 'UNDER_REVIEW' });
  for (const id of [f.application, second, third, fourth]) assert.equal(await countBefore(id), before[id] + 1, `exactly one new notification for ${id}`);
  assert.equal(await db.collection('notifications').countDocuments({ account_id: other.student, event: 'APPLICATION_STATUS' }), otherBefore, 'the untouched candidate on another challenge is not notified');
});
