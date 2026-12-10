// Contact & Investigation Panel §3F: internal evaluator notes are never in a support response, and every
// view that can carry notes leaves them out unless the caller asks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { skip } from '../testSupport/mongo.js';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';
import { registeredRoutes } from '../testSupport/routes.js';
import { defaultOsfScore, osfScoreDocument } from '../testSupport/osfScore.js';
import { hashPassword, newId } from '../security.js';
import { osfEvaluationView } from '../osfScores.js';
import { scoreRevisionView } from '../osfScoreHistory.js';

const NOTE = 'SENTINEL-EVALUATOR-NOTE', COMPANY_NOTE = 'SENTINEL-COMPANY-NOTE';
const NOTE_KEY = /internal_?notes|candidate_?notes|evaluator_?notes/i;
const noteKeys = value => value && typeof value === 'object'
  ? Object.entries(value).flatMap(([key, child]) => [...(NOTE_KEY.test(key) ? [key] : []), ...noteKeys(child)]) : [];

// One sample request for every GET route under /support. A new route fails the test until it is listed here
// with a request that returns real records, so its response is checked for internal notes.
const SUPPORT_REQUESTS = {
  '/support/auth/session': () => '/support/auth/session',
  '/support/overview': () => '/support/overview',
  '/support/students/:id': s => `/support/students/${s.student}`,
  '/support/companies/:id': s => `/support/companies/${s.company}`,
  '/support/investigations/:requestId': s => `/support/investigations/${s.request}`,
  '/support/challenges/:id': s => `/support/challenges/${s.challenge}`,
  '/support/submissions/:id': () => '/support/submissions/OSF-NOTES001',
  '/support/submissions/:id/file': () => '/support/submissions/OSF-NOTES001/file',
  '/support/submissions/:id/evaluation': () => '/support/submissions/OSF-NOTES001/evaluation',
  '/support/submissions/:id/history': () => '/support/submissions/OSF-NOTES001/history',
  '/support/search': s => `/support/search?q=${s.student}`,
  '/support/contact-requests': () => '/support/contact-requests',
  '/support/contact-requests/:id': s => `/support/contact-requests/${s.request}`,
  '/support/contact-requests/:id/attachments/:attachmentId': s => `/support/contact-requests/${s.request}/attachments/${s.attachment}`,
};

test('internal notes are opt-in and never reach the support namespace', { skip }, async t => {
  const { db, api, admin } = await adminHarness();
  const { candidateView } = await import('../shortlist.js');
  const { createRepositories } = await import('../repositories/index.js');
  const f = await workflowFixture(db), ts = new Date().toISOString();
  await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED', candidate_notes: COMPANY_NOTE } });
  await db.collection('submissions').insertOne({ _id: newId(), application_id: f.application, submission_code: 'OSF-NOTES001', submitted_at: ts });

  await t.test('the shared views leave notes out unless asked', async () => {
    const stored = { ...osfScoreDocument([8, 7, 9], 80, { internal_notes: NOTE }), _id: f.application, application_id: f.application };
    const row = { _id: 'r1', revision: 1, criterion_scores: stored.criterion_scores, weighted_total: 80, internal_notes: NOTE, outcome: stored.outcome };
    const application = { _id: f.application, status: 'SUBMITTED', student_id: f.student };
    for (const view of [osfEvaluationView(stored), scoreRevisionView(row), [row].map(scoreRevisionView), candidateView(application, { evaluation: stored })]) {
      assert.deepEqual(noteKeys(view), []);
      assert.equal(JSON.stringify(view).includes(NOTE), false);
    }
    assert.equal(osfEvaluationView(stored, { includeInternalNotes: true }).internalNotes, NOTE);
    assert.equal(scoreRevisionView(row, { includeInternalNotes: true }).internalNotes, NOTE);
    assert.equal(candidateView(application, { evaluation: stored }, { includeInternalNotes: true }).evaluation.internalNotes, NOTE);

    const { applications, conn } = await createRepositories();
    t.after(() => conn.close());
    const quiet = await applications.listForChallenge(f.challenge, Date.now(), ts);
    assert.deepEqual(noteKeys(quiet), []);
    assert.equal(JSON.stringify(quiet).includes(COMPANY_NOTE), false);
  });

  await t.test('the Admin Panel and the owning company still see their own notes', async () => {
    const boss = await admin('SUPER_ADMIN'), as = (path, options = {}) => api(path, { cookie: boss.cookie, ...options });
    const saved = await as(`/admin/evaluations/${f.application}`, { method: 'PUT', body: defaultOsfScore([8, 7, 9], { internalNotes: NOTE }) });
    assert.equal(saved.status, 200, saved.text);
    assert.equal(saved.body.evaluation.internalNotes, NOTE);
    const detail = (await as(`/admin/evaluations/${f.application}`)).body;
    assert.equal(detail.evaluation.internalNotes, NOTE);
    assert.equal(detail.scoreHistory[0].internalNotes, NOTE);
    await db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'UNDER_REVIEW' } });
    const published = await as(`/admin/evaluations/${f.application}/feedback/publish`, { method: 'POST', body: {} });
    assert.equal(published.body.evaluation.internalNotes, NOTE);
    assert.equal((await as(`/admin/challenges/${f.challenge}/shortlist`)).body.candidates[0].evaluation.internalNotes, NOTE);
    const company = await api(`/company/challenges/${f.challenge}/applications`, { cookie: f.companyCookie });
    assert.equal(company.body.applications[0].internalNotes, COMPANY_NOTE);
    assert.equal(company.text.includes(NOTE), false);
  });

  await t.test('no support response carries an internal note', async () => {
    const secret = `Aa1!${randomBytes(18).toString('base64url')}`, email = `${newId()}@example.test`;
    await db.collection('admin_users').insertOne({ _id: newId(), email, role: 'SUPPORT_INVESTIGATOR', account_status: 'ACTIVE', password_hash: await hashPassword(secret) });
    const cookie = (await api('/support/auth/login', { method: 'POST', body: { email, password: secret } })).setCookie.split(';')[0];
    // Real records behind every route: a contact request that links them all, with an attachment.
    const seeded = { ...f };
    const request = await api('/student/contact-requests', { method: 'POST', cookie: f.studentCookie, body: { subject: 'Review question', description: 'Where is my result?', studentId: f.student, companyId: f.company, challengeId: f.challenge, submissionId: 'OSF-NOTES001' } });
    assert.equal(request.status, 201, request.text);
    seeded.request = request.body.request.id;
    const upload = await api(`/student/contact-requests/${seeded.request}/attachment`, { method: 'PUT', cookie: f.studentCookie, headers: { 'content-type': 'text/plain', 'x-file-name': 'note.txt' }, rawBody: Buffer.from('attached text') });
    assert.equal(upload.status, 201, upload.text);
    seeded.attachment = upload.body.attachment.id;
    // The submission gets a stored file so its download route answers with real content.
    const key = `${'ab'.repeat(16)}.txt`, { writeFile, mkdir } = await import('node:fs/promises');
    await mkdir(new URL('../uploads/', import.meta.url), { recursive: true });
    await writeFile(new URL(`../uploads/${key}`, import.meta.url), 'submitted file');
    t.after(async () => (await import('../platform.js')).removeUpload(key));
    await db.collection('submission_files').insertOne({ _id: 'notes-file', application_id: f.application, storage_key: key, original_name: 'work.txt', mime_type: 'text/plain', size_bytes: 14, created_at: ts });
    await db.collection('submissions').updateOne({ application_id: f.application }, { $set: { file_reference: 'notes-file' } });
    const { removeUpload } = await import('../platform.js');

    const { app } = await import('../index.js');
    const reads = registeredRoutes(app).filter(r => r.method === 'GET' && /^\/support(\/|$)/i.test(r.path)).map(r => r.path);
    assert.deepEqual(reads.filter(path => !SUPPORT_REQUESTS[path]), [], 'add each new support route to SUPPORT_REQUESTS');
    for (const path of reads) {
      const response = await api(SUPPORT_REQUESTS[path](seeded), { cookie });
      assert.equal(response.status, 200, `${path}: ${response.text}`);
      assert.deepEqual(noteKeys(response.body), [], path);
      assert.equal(response.text.includes(NOTE) || response.text.includes(COMPANY_NOTE), false, path);
    }
    for (const a of (await db.collection('contact_requests').findOne({ _id: seeded.request })).attachments) await removeUpload(a.storage_key);
  });
});
