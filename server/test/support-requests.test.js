// Contact & Investigation Panel §3B and §4: the request list and detail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip } from '../testSupport/mongo.js';
import { supportHarness } from '../testSupport/supportHarness.js';
import { workflowFixture } from '../testSupport/workflowFixture.js';

test('support reads contact requests: fields, filters, link states and the attachment', { skip }, async t => {
  // Registered before the harness so the uploaded file is removed while the database is still open.
  let db, removeUpload;
  t.after(async () => { for (const r of await db.collection('contact_requests').find({}).toArray()) for (const a of r.attachments) await removeUpload(a.storage_key); });
  const harness = await supportHarness(), api = harness.api;
  db = harness.db;
  ({ removeUpload } = await import('../platform.js'));
  const f = await workflowFixture(db), { cookie } = await harness.support();
  await db.collection('submissions').insertOne({ _id: 's1', application_id: f.application, submission_code: 'OSF-LINKED01', project_title: 'Linked project', submitted_at: new Date().toISOString() });
  await db.collection('challenges').insertOne({ _id: 'draft-challenge', company_id: f.company, role_title: 'Unpublished draft', status: 'DRAFT' });

  const created = await api('/student/contact-requests', { method: 'POST', cookie: f.studentCookie, body: { subject: 'All linked', description: 'Everything is attached.', studentId: f.student, companyId: f.company, challengeId: f.challenge, submissionId: 'OSF-LINKED01' } });
  assert.equal(created.status, 201, created.text);
  const id = created.body.request.id;
  const upload = await api(`/student/contact-requests/${id}/attachment`, { method: 'PUT', cookie: f.studentCookie, headers: { 'content-type': 'text/plain', 'x-file-name': 'log.txt' }, rawBody: Buffer.from('error log line') });
  assert.equal(upload.status, 201, upload.text);
  const base = { requester_name: 'Workflow Company', requester_email: 'company@example.test', description: 'Body.', student_id: null, company_id: null, challenge_id: null, submission_id: null, attachments: [] };
  await db.collection('contact_requests').insertMany([
    { ...base, _id: 'bare', requester_type: 'COMPANY', requester_id: f.company, subject: 'No links', created_at: '2026-01-10T08:00:00.000Z' },
    { ...base, _id: 'dangling', requester_type: 'COMPANY', requester_id: 'gone-company', subject: 'Dangling', challenge_id: 'deleted-challenge', student_id: 'deleted-student', company_id: 'deleted-company', submission_id: 'OSF-DELETED1', created_at: '2026-02-10T08:00:00.000Z' },
    { ...base, _id: 'draft', requester_type: 'STUDENT', requester_id: f.account, subject: 'Draft link', challenge_id: 'draft-challenge', created_at: '2026-03-10T08:00:00.000Z' },
  ]);
  const get = path => api(path, { cookie });
  const ids = async query => { const response = await get(`/support/contact-requests${query}`); assert.equal(response.status, 200, response.text); return response.body.requests.map(r => r.id); };

  // §3A Overview: totals by requester type and the newest requests, never more than five.
  const overview = (await get('/support/overview')).body;
  assert.deepEqual(Object.keys(overview).sort(), ['byRequesterType', 'recentRequests', 'totalRequests']);
  assert.deepEqual([overview.totalRequests, overview.byRequesterType], [4, { STUDENT: 2, COMPANY: 2 }]);
  assert.deepEqual(overview.recentRequests.map(r => r.id), [id, 'draft', 'dangling', 'bare']);
  assert.ok(overview.recentRequests.every(r => r.createdAt));
  await db.collection('contact_requests').insertMany([1, 2].map(n => ({ ...base, _id: `old-${n}`, requester_type: 'COMPANY', requester_id: f.company, subject: 'Older', created_at: `2025-01-0${n}T08:00:00.000Z` })));
  const bounded = (await get('/support/overview')).body;
  assert.deepEqual([bounded.totalRequests, bounded.recentRequests.map(r => r.id)], [6, [id, 'draft', 'dangling', 'bare', 'old-2']]);
  await db.collection('contact_requests').deleteMany({ _id: { $in: ['old-1', 'old-2'] } });

  const list = (await get('/support/contact-requests')).body;
  assert.deepEqual([list.total, list.page, list.limit, list.requests.map(r => r.id)], [4, 1, 25, [id, 'draft', 'dangling', 'bare']]);
  const [first] = list.requests;
  assert.deepEqual(Object.keys(first).sort(), ['challengeId', 'companyId', 'createdAt', 'id', 'links', 'requesterEmail', 'requesterName', 'requesterType', 'studentId', 'subject', 'submissionId']);
  assert.deepEqual(first.links, {
    requester: { id: f.student, state: 'RESOLVED', name: 'Workflow Student' },
    student: { id: f.student, state: 'RESOLVED', name: 'Workflow Student' },
    company: { id: f.company, state: 'RESOLVED', name: 'Workflow Company' },
    challenge: { id: f.challenge, state: 'RESOLVED', name: 'Workflow challenge' },
    submission: { id: 'OSF-LINKED01', state: 'RESOLVED', name: 'Linked project' },
  });
  const byId = Object.fromEntries(list.requests.map(r => [r.id, r]));
  for (const key of ['student', 'company', 'challenge', 'submission']) {
    assert.equal(byId.bare.links[key].state, 'NOT_LINKED', key);
    assert.equal(byId.dangling.links[key].state, 'NOT_FOUND', key);
  }
  assert.equal(byId.dangling.links.requester.state, 'NOT_FOUND');
  assert.deepEqual(byId.draft.links.challenge, { id: 'draft-challenge', state: 'RESTRICTED' });
  assert.equal(JSON.stringify(list).includes('Unpublished draft'), false);

  assert.deepEqual(await ids('?requesterType=COMPANY'), ['dangling', 'bare']);
  assert.deepEqual(await ids('?from=2026-02-01&to=2026-03-10'), ['draft', 'dangling']);
  assert.deepEqual(await ids(`?challengeId=${f.challenge}`), [id]);
  assert.deepEqual(await ids('?submissionId=osf-linked01'), [id]);
  assert.deepEqual(await ids('?limit=2&page=2'), ['dangling', 'bare']);
  for (const query of ['?requesterType=ADMIN', '?from=yesterday', '?from=2026-03-01&to=2026-01-01', '?challengeId=a&challengeId=b']) assert.equal((await get(`/support/contact-requests${query}`)).status, 400, query);

  const detail = (await get(`/support/contact-requests/${id}`)).body.request;
  assert.deepEqual([detail.description, detail.attachments.map(a => a.name), detail.links.submission.state], ['Everything is attached.', ['log.txt'], 'RESOLVED']);
  assert.equal('status' in detail, false);
  const file = await get(`/support/contact-requests/${id}/attachments/${detail.attachments[0].id}`);
  assert.deepEqual([file.status, file.text], [200, 'error log line']);
  assert.equal(JSON.stringify(detail).includes('storage'), false);
  assert.equal((await get(`/support/contact-requests/${id}/attachments/unknown`)).status, 404);
  assert.equal((await get('/support/contact-requests/unknown')).status, 404);
  assert.equal((await api(`/support/contact-requests/${id}`)).status, 401);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal((await api(`/support/contact-requests/${id}`, { method, cookie, body: { subject: 'changed' } })).status, 403, method);
});
