import test from 'node:test';
import assert from 'node:assert/strict';
import { skip } from '../testSupport/mongo.js';
import { adminHarness } from '../testSupport/adminHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';

test('contact requests: submission, ownership of links, own-only lists and the attachment', { skip }, async t => {
  // Registered before the harness so the uploaded file is removed while the database is still open.
  let db, removeUpload;
  t.after(async () => { for (const r of await db.collection('contact_requests').find({}).toArray()) for (const a of r.attachments) await removeUpload(a.storage_key); });
  const harness = await adminHarness(), api = harness.api;
  db = harness.db;
  ({ removeUpload } = await import('../platform.js'));
  const mine = await workflowFixture(db), other = await workflowFixture(db);
  const ts = new Date().toISOString();
  for (const [f, code] of [[mine, 'OSF-MINE0001'], [other, 'OSF-OTHER001']]) await db.collection('submissions').insertOne({ _id: `sub-${f.application}`, application_id: f.application, submission_code: code, submitted_at: ts });
  const post = (side, cookie, body) => api(`/${side}/contact-requests`, { method: 'POST', cookie, body });
  const ownLinks = f => ({ studentId: f.student, companyId: f.company, challengeId: f.challenge });

  // A student: every link of their own, the Submission ID typed in lower case, and a forged identity that is ignored.
  const created = await post('student', mine.studentCookie, { subject: '  Upload problem ', description: 'The page shows an error.', ...ownLinks(mine), submissionId: 'osf-mine0001',
    requesterEmail: 'someone@else.example', requesterName: 'Someone Else', requesterType: 'COMPANY', status: 'CLOSED' });
  assert.equal(created.status, 201, created.text);
  const request = created.body.request;
  assert.deepEqual({ ...request, id: 'x', createdAt: 'x' }, { id: 'x', createdAt: 'x', requesterType: 'STUDENT', requesterName: 'Workflow Student', requesterEmail: `${mine.account}@example.test`,
    subject: 'Upload problem', description: 'The page shows an error.', studentId: mine.student, companyId: mine.company, challengeId: mine.challenge, submissionId: 'OSF-MINE0001', attachments: [] });
  const stored = await db.collection('contact_requests').findOne({ _id: request.id });
  assert.equal(stored.requester_id, mine.account);
  assert.equal(stored.requester_email, `${mine.account}@example.test`);
  assert.equal('status' in stored, false, 'the specification gives requests no status');
  const audit = await db.collection('audit_logs').findOne({ action: 'contact_request.create', resource_id: request.id });
  assert.equal(audit.actor_role, 'student');
  assert.equal(JSON.stringify(audit).includes('The page shows an error.'), false);

  // A company, including one that OSF has not approved: links are optional.
  await db.collection('companies').updateOne({ _id: mine.company }, { $set: { approval_status: 'SUSPENDED' } });
  const company = await post('company', mine.companyCookie, { subject: 'Account on hold', description: 'Please explain why.' });
  assert.equal(company.status, 201, company.text);
  assert.equal(company.body.request.requesterType, 'COMPANY');
  assert.equal(company.body.request.requesterName, 'Workflow Company');
  assert.equal(company.body.request.requesterEmail, `${mine.company}@example.test`);
  assert.deepEqual([company.body.request.studentId, company.body.request.companyId, company.body.request.challengeId, company.body.request.submissionId], [null, null, null, null]);
  await db.collection('companies').updateOne({ _id: mine.company }, { $set: { approval_status: 'APPROVED' } });
  const companyLinks = await post('company', mine.companyCookie, { subject: 'About an applicant', description: 'Details inside.', ...ownLinks(mine), submissionId: 'OSF-MINE0001' });
  assert.equal(companyLinks.status, 201, companyLinks.text);

  // Nobody can attach a record that belongs to someone else, and nothing is stored when they try.
  const before = await db.collection('contact_requests').countDocuments({});
  const foreign = { ...ownLinks(other), submissionId: 'OSF-OTHER001' };
  for (const [side, cookie, rejected] of [['student', mine.studentCookie, ['companyId', 'studentId', 'submissionId']], ['company', mine.companyCookie, ['challengeId', 'companyId', 'studentId', 'submissionId']]]) {
    const refused = await post(side, cookie, { subject: 'Foreign', description: 'Foreign records.', ...foreign });
    assert.equal(refused.status, 400, `${side}: ${refused.text}`);
    assert.deepEqual(Object.keys(refused.body.fields).sort(), rejected);
    const unknown = await post(side, cookie, { subject: 'Unknown', description: 'Unknown record.', submissionId: 'OSF-NOPE0000' });
    assert.equal(unknown.body.fields.submissionId, refused.body.fields.submissionId, 'unknown and foreign records read the same');
  }
  // A student may link a challenge they never applied to, as long as it exists. Nothing else about ownership moves.
  const elsewhere = await post('student', mine.studentCookie, { subject: 'Cannot apply', description: 'The challenge will not accept me.', challengeId: other.challenge });
  assert.equal(elsewhere.status, 201, elsewhere.text);
  assert.equal(elsewhere.body.request.challengeId, other.challenge);
  const missing = await post('student', mine.studentCookie, { subject: 'Missing', description: 'No such challenge.', challengeId: 'no-such-challenge' });
  assert.deepEqual([missing.status, Object.keys(missing.body.fields)], [400, ['challengeId']]);
  await db.collection('contact_requests').deleteOne({ _id: elsewhere.body.request.id });
  // Per-field validation.
  const empty = await post('student', mine.studentCookie, {});
  assert.equal(empty.status, 400);
  assert.deepEqual(Object.keys(empty.body.fields).sort(), ['description', 'subject']);
  const bad = await post('company', mine.companyCookie, { subject: 'x'.repeat(201), description: 'y'.repeat(5001), challengeId: { $ne: null }, studentId: 'z'.repeat(65) });
  assert.deepEqual(Object.keys(bad.body.fields).sort(), ['challengeId', 'description', 'studentId', 'subject']);
  assert.equal(await db.collection('contact_requests').countDocuments({}), before);

  // Each requester sees only their own requests.
  assert.equal((await post('student', other.studentCookie, { subject: 'Other', description: 'Other student.' })).status, 201);
  const list = async (side, cookie) => (await api(`/${side}/contact-requests`, { cookie })).body.requests;
  assert.deepEqual((await list('student', mine.studentCookie)).map(r => r.subject), ['Upload problem']);
  assert.deepEqual((await list('student', other.studentCookie)).map(r => r.subject), ['Other']);
  assert.deepEqual((await list('company', mine.companyCookie)).map(r => r.subject), ['About an applicant', 'Account on hold']);
  assert.deepEqual(await list('company', other.companyCookie), []);
  for (const side of ['student', 'company']) {
    assert.equal((await api(`/${side}/contact-requests`)).status, 401);
    assert.equal((await api(`/${side}/contact-requests`, { method: 'POST', body: { subject: 'a', description: 'b' } })).status, 401);
  }

  // The attachment: same types as a submission upload, owner only, one per request, never replaced.
  const upload = (cookie, side, id, name = 'proof.pdf', mime = 'application/pdf', bytes = '%PDF-1.4 proof') =>
    api(`/${side}/contact-requests/${id}/attachment`, { method: 'PUT', cookie, headers: { 'content-type': mime, 'x-file-name': name }, rawBody: Buffer.from(bytes) });
  assert.equal((await upload(other.studentCookie, 'student', request.id)).status, 404);
  assert.equal((await upload(mine.companyCookie, 'company', request.id)).status, 404);
  assert.equal((await upload(mine.studentCookie, 'student', request.id, 'run.exe', 'application/octet-stream', 'MZ')).status, 400);
  assert.equal((await upload(mine.studentCookie, 'student', request.id, 'fake.pdf', 'application/pdf', 'not a pdf')).status, 400);
  const attached = await upload(mine.studentCookie, 'student', request.id);
  assert.equal(attached.status, 201, attached.text);
  assert.deepEqual([attached.body.attachment.name, attached.body.attachment.mimeType], ['proof.pdf', 'application/pdf']);
  assert.equal((await upload(mine.studentCookie, 'student', request.id, 'second.pdf')).status, 409);
  const [seen] = await list('student', mine.studentCookie);
  assert.deepEqual(seen.attachments, [attached.body.attachment]);
  assert.equal(JSON.stringify(seen).includes('storage'), false);

  // A student who has not made a profile is named by the registered email, never by anything in the body.
  await db.collection('students').deleteOne({ _id: other.student });
  const nameless = await post('student', other.studentCookie, { subject: 'No profile yet', description: 'Cannot finish sign-up.', requesterName: 'Typed Name' });
  assert.equal(nameless.status, 201, nameless.text);
  assert.deepEqual([nameless.body.request.requesterName, nameless.body.request.requesterEmail], [`${other.account}@example.test`, `${other.account}@example.test`]);

  // There is no way to edit or re-status a submitted request.
  for (const method of ['PUT', 'PATCH', 'DELETE']) assert.equal((await api(`/student/contact-requests/${request.id}`, { method, cookie: mine.studentCookie, body: { subject: 'new' } })).status, 404);
});
