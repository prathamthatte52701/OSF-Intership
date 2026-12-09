import express from 'express';
import { randomBytes } from 'node:crypto';
import { InputError } from './validation.js';
import { changeApplicationStatus } from './applicationStatus.js';
import { newId } from './security.js';
import { osfOnly } from './sessions.js';
import { lockVisibleApplication } from './adminVisibility.js';

// FRD section 7: conditional cross-questioning. Only OSF admins ask; the student answers their own
// questions until the response deadline; answers then stand as recorded. Every round is retained.
// Rules recorded: answers editable until the deadline while the application is CROSS_QUESTIONING;
// locked afterwards; a missed deadline leaves the answers as they are and the evaluator may proceed.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const qid = () => randomBytes(6).toString('hex');
export const openFor = (round, app, latest, now = Date.now()) => app?.status === 'CROSS_QUESTIONING' && round.round === latest && Date.parse(round.response_deadline) > now;
// Item 4: a round is overdue when it is still the latest round, unanswered, not yet marked
// reviewed, and its deadline has passed — computed, never stored.
const isOverdue = (r, latest, now = Date.now()) => r.round === latest && !r.submitted_at && !r.reviewed_at && Date.parse(r.response_deadline) <= now;
export const roundView = (r, app, latest) => ({ id: r._id, round: r.round, questions: r.questions, responseDeadline: r.response_deadline,
  answers: r.answers || {}, submittedAt: r.submitted_at ?? null, updatedAt: r.updated_at ?? null, editable: openFor(r, app, latest),
  reviewedAt: r.reviewed_at ?? null, overdue: isOverdue(r, latest) });

function questionInput(body) {
  const fields = {};
  const list = body?.questions;
  if (!Array.isArray(list) || list.length < 1 || list.length > 10) fields.questions = 'Add 1 to 10 questions.';
  else list.forEach((q, i) => { if (typeof q !== 'string' || q.trim().length < 5 || q.trim().length > 2000) fields.questions = `Question ${i + 1} must be 5 to 2000 characters.`; });
  const deadline = Date.parse(body?.responseDeadline);
  if (typeof body?.responseDeadline !== 'string' || !Number.isFinite(deadline) || deadline <= Date.now()) fields.responseDeadline = 'Choose a response deadline in the future.';
  if (Object.keys(fields).length) throw new InputError('Fix the highlighted fields and send again.', 400, { fields });
  return { questions: list.map(q => ({ id: qid(), text: q.trim() })), responseDeadline: new Date(deadline).toISOString() };
}

export function createCrossQuestionRouter({ conn, governance: g, adminAuth, studentAuth }) {
  const r = express.Router(), C = name => conn.db.collection(name);
  const rounds = applicationId => C('cross_questions').find({ application_id: applicationId }).sort({ round: 1 }).toArray();

  r.post('/admin/evaluations/:id/questions', osfOnly, adminAuth, route(async (req, res) => {
    const input = questionInput(req.body);
    const round = await g.transaction(async opts => {
      const a = await lockVisibleApplication(conn.db, req.params.id, req.admin, opts);
      if (!a) throw new InputError('Application not found.', 404);
      if (a.status !== 'UNDER_REVIEW') throw new InputError('Questions can be sent while the submission is under review.', 409);
      const last = await C('cross_questions').find({ application_id: a._id }, opts).sort({ round: -1 }).limit(1).next();
      const ts = new Date().toISOString();
      const doc = { _id: newId(), application_id: a._id, student_id: a.student_id, round: (last?.round || 0) + 1, questions: input.questions,
        response_deadline: input.responseDeadline, answers: {}, submitted_at: null, created_by: req.admin.id, created_at: ts, updated_at: ts };
      await C('cross_questions').insertOne(doc, opts);
      // The status helper sends the one student notification, linking to /student/applications/:id.
      const moved = await changeApplicationStatus({ db: conn.db, g }, a._id, 'CROSS_QUESTIONING', { role: 'admin', id: req.admin.id }, opts);
      await g.audit({ role: 'admin', id: req.admin.id }, 'cross_questions.assign', a._id, { round: doc.round, count: doc.questions.length, response_deadline: doc.response_deadline }, opts);
      return roundView(doc, moved, doc.round);
    });
    res.status(201).json({ round });
  }));

  // Item 4: edit an open round's own questions. Only while still open and only before the student
  // has started answering — editing after that would silently invalidate retained work.
  r.put('/admin/evaluations/:id/questions/:round', osfOnly, adminAuth, route(async (req, res) => {
    const input = questionInput(req.body);
    const round = await g.transaction(async opts => {
      const a = await lockVisibleApplication(conn.db, req.params.id, req.admin, opts);
      const doc = await C('cross_questions').findOne({ _id: req.params.round, application_id: a._id }, opts);
      if (!doc) throw new InputError('Questions not found.', 404);
      const last = await C('cross_questions').find({ application_id: a._id }, opts).sort({ round: -1 }).limit(1).next();
      if (!openFor(doc, a, last.round)) throw new InputError('This round can no longer be edited.', 409);
      if (doc.submitted_at) throw new InputError('The student has already started answering; editing now would invalidate their recorded work.', 409);
      const ts = new Date().toISOString();
      const updated = await C('cross_questions').findOneAndUpdate({ _id: doc._id, submitted_at: null }, {
        $set: { questions: input.questions, response_deadline: input.responseDeadline, updated_at: ts },
        $push: { edit_history: { questions: doc.questions, response_deadline: doc.response_deadline, edited_by: req.admin.id, edited_at: ts } },
      }, { ...opts, returnDocument: 'after' });
      if (!updated) throw new InputError('The student has already started answering; editing now would invalidate their recorded work.', 409);
      await g.audit({ role: 'admin', id: req.admin.id }, 'cross_questions.edit', a._id, { round: doc.round,
        previous_value: { questions: doc.questions, responseDeadline: doc.response_deadline },
        new_value: { questions: input.questions, responseDeadline: input.responseDeadline } }, opts);
      return roundView(updated, a, last.round);
    });
    res.json({ round });
  }));

  // Item 4: extend a round's deadline. Forward-only; allowed even after the student has answered,
  // since giving more time never invalidates what was already given.
  r.put('/admin/evaluations/:id/questions/:round/deadline', osfOnly, adminAuth, route(async (req, res) => {
    const deadline = Date.parse(req.body?.responseDeadline);
    if (typeof req.body?.responseDeadline !== 'string' || !Number.isFinite(deadline)) throw new InputError('Choose a valid response deadline.', 400, { fields: { responseDeadline: 'Choose a valid response deadline.' } });
    if (deadline <= Date.now()) throw new InputError('Choose a response deadline in the future.', 400, { fields: { responseDeadline: 'Choose a response deadline in the future.' } });
    const round = await g.transaction(async opts => {
      const a = await lockVisibleApplication(conn.db, req.params.id, req.admin, opts);
      const doc = await C('cross_questions').findOne({ _id: req.params.round, application_id: a._id }, opts);
      if (!doc) throw new InputError('Questions not found.', 404);
      if (deadline <= Date.parse(doc.response_deadline)) throw new InputError('The new deadline must be later than the current one.', 409, { fields: { responseDeadline: 'Choose a later deadline.' } });
      const ts = new Date().toISOString(), newDeadline = new Date(deadline).toISOString();
      const updated = await C('cross_questions').findOneAndUpdate({ _id: doc._id, response_deadline: doc.response_deadline }, {
        $set: { response_deadline: newDeadline, updated_at: ts },
        $push: { edit_history: { questions: doc.questions, response_deadline: doc.response_deadline, edited_by: req.admin.id, edited_at: ts } },
      }, { ...opts, returnDocument: 'after' });
      if (!updated) throw new InputError('This deadline changed while you were working. Reload and try again.', 409);
      const last = await C('cross_questions').find({ application_id: a._id }, opts).sort({ round: -1 }).limit(1).next();
      await g.audit({ role: 'admin', id: req.admin.id }, 'cross_questions.extend_deadline', a._id, { round: doc.round,
        previous_value: { responseDeadline: doc.response_deadline }, new_value: { responseDeadline: newDeadline } }, opts);
      return roundView(updated, a, last.round);
    });
    res.json({ round });
  }));

  // Item 4: a one-way flag, used later by the Overview's "awaiting cross-question reply" count.
  r.post('/admin/evaluations/:id/questions/:round/reviewed', osfOnly, adminAuth, route(async (req, res) => {
    const round = await g.transaction(async opts => {
      const a = await lockVisibleApplication(conn.db, req.params.id, req.admin, opts);
      const doc = await C('cross_questions').findOne({ _id: req.params.round, application_id: a._id }, opts);
      if (!doc) throw new InputError('Questions not found.', 404);
      const ts = new Date().toISOString();
      const updated = await C('cross_questions').findOneAndUpdate({ _id: doc._id, reviewed_at: null }, { $set: { reviewed_at: ts } }, { ...opts, returnDocument: 'after' });
      if (updated) await g.audit({ role: 'admin', id: req.admin.id }, 'cross_questions.reviewed', a._id, { round: doc.round, previous_value: { reviewedAt: null }, new_value: { reviewedAt: ts } }, opts);
      const last = await C('cross_questions').find({ application_id: a._id }, opts).sort({ round: -1 }).limit(1).next();
      return roundView(updated ?? doc, a, last.round);
    });
    res.json({ round });
  }));

  async function ownApplication(req) {
    const a = await C('applications').findOne({ _id: req.params.id, student_id: req.student.student_id });
    if (!a) throw new InputError('Application not found.', 404);
    return a;
  }
  r.get('/student/applications/:id/questions', studentAuth, route(async (req, res) => {
    const a = await ownApplication(req), list = await rounds(a._id), latest = list.at(-1)?.round;
    res.json({ rounds: list.map(x => roundView(x, a, latest)) });
  }));
  r.put('/student/applications/:id/questions/:round', studentAuth, route(async (req, res) => {
    const a = await ownApplication(req);
    const answers = req.body?.answers;
    const saved = await g.transaction(async opts => {
      const doc = await C('cross_questions').findOne({ _id: req.params.round, application_id: a._id }, opts);
      if (!doc) throw new InputError('Questions not found.', 404);
      const current = await C('applications').findOne({ _id: a._id }, opts);
      const last = await C('cross_questions').find({ application_id: a._id }, opts).sort({ round: -1 }).limit(1).next();
      if (!openFor(doc, current, last.round)) throw new InputError('The response deadline has passed or OSF has completed this review. Your recorded answers stand.', 409);
      const fields = {}, clean = {};
      if (!answers || typeof answers !== 'object' || Array.isArray(answers)) fields._form = 'Answer every question.';
      else {
        for (const key of Object.keys(answers)) if (!doc.questions.some(q => q.id === key)) fields[key] = 'This question does not exist.';
        for (const q of doc.questions) {
          const v = answers[q.id];
          if (typeof v !== 'string' || !v.trim()) fields[q.id] = 'Answer this question.';
          else if (v.trim().length > 5000) fields[q.id] = 'Answers must be 5000 characters or fewer.';
          else clean[q.id] = v.trim();
        }
      }
      if (Object.keys(fields).length) throw new InputError('Fix the highlighted answers and submit again.', 400, { fields });
      // Canonical replay is a read: no revision, timestamp, audit or notification changes.
      if (doc.submitted_at && Object.keys(doc.answers || {}).length === doc.questions.length && doc.questions.every(q => doc.answers?.[q.id] === clean[q.id])) return roundView(doc, current, last.round);
      // The status helper also writes this application, so a concurrent OSF decision cannot
      // commit alongside an answer based on an older CROSS_QUESTIONING snapshot.
      const held = await C('applications').findOneAndUpdate({ _id: a._id, student_id: req.student.student_id, status: 'CROSS_QUESTIONING', status_revision: current.status_revision ?? null },
        { $inc: { operation_revision: 1 } }, { ...opts, returnDocument: 'after' });
      if (!held) throw new InputError('OSF has completed this review. Your recorded answers stand.', 409);
      const ts = new Date().toISOString();
      const revision = (doc.answer_revision ?? 0) + 1;
      const updated = await C('cross_questions').findOneAndUpdate({ _id: doc._id, answer_revision: doc.answer_revision ?? null, response_deadline: { $gt: ts } }, { $set: { answers: clean, answer_revision: revision, updated_at: ts, submitted_at: doc.submitted_at || ts } }, { ...opts, returnDocument: 'after' });
      if (!updated) throw new InputError('The response deadline has passed. Your recorded answers stand.', 409);
      await g.audit({ role: 'student', id: req.student.student_id }, 'cross_questions.answer', a._id, { round: doc.round, answer_revision: revision,
        previous_value: { answer_revision: doc.answer_revision ?? 0, submitted_at: doc.submitted_at ?? null, updated_at: doc.updated_at ?? null },
        new_value: { answer_revision: revision, submitted_at: updated.submitted_at, updated_at: updated.updated_at } }, opts);
      await g.admins('CROSS_QUESTIONS_ANSWERED', `${doc._id}:answers:${revision}`, doc.submitted_at ? 'A student updated their answers to OSF questions.' : 'A student answered OSF questions.', opts, `/admin/evaluations/${a._id}`);
      return roundView(updated, current, last.round);
    });
    res.json({ round: saved });
  }));
  return r;
}
