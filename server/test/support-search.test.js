// Contact & Investigation Panel §4: search by each of the nine identifiers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { skip } from '../testSupport/mongo.js';
import { supportHarness } from '../testSupport/supportHarness.js';

test('support search finds each identifier, treats the term literally and hides restricted content', { skip }, async () => {
  const { db, api, support } = await supportHarness(), { cookie } = await support(), ts = new Date().toISOString();
  await db.collection('student_users').insertOne({ _id: 'acc-1', email: 'meera.rao@college.example', account_status: 'ACTIVE' });
  await db.collection('students').insertOne({ _id: 'stu-1', account_id: 'acc-1', full_name: 'Meera Rao', about: 'PRIVATE-ABOUT' });
  await db.collection('companies').insertOne({ _id: 'com-1', company_name: 'Banyan Systems', email: 'hr@banyan.example', pan: 'PRIVATE-PAN' });
  await db.collection('challenges').insertMany([
    { _id: 'cha-1', company_id: 'com-1', role_title: 'Telemetry Dashboard', status: 'PUBLISHED', task_description: 'PRIVATE-TASK' },
    { _id: 'cha-2', company_id: 'com-1', role_title: 'Telemetry Secret Draft', status: 'DRAFT' },
  ]);
  await db.collection('applications').insertOne({ _id: 'app-1', challenge_id: 'cha-1', student_id: 'stu-1', status: 'SUBMITTED' });
  await db.collection('submissions').insertOne({ _id: 'sub-1', application_id: 'app-1', submission_code: 'OSF-FIND0001', project_title: 'Sensor board', submitted_at: ts });
  await db.collection('contact_requests').insertOne({ _id: 'req-1', requester_type: 'STUDENT', requester_id: 'acc-1', requester_email: 'meera.rao@college.example', subject: 'Cannot upload', description: 'PRIVATE-DESCRIPTION', attachments: [], created_at: ts });

  const search = async q => { const response = await api(`/support/search?q=${encodeURIComponent(q)}`, { cookie }); assert.equal(response.status, 200, response.text); return response.body; };
  const hits = async (q, group) => (await search(q)).results[group].map(h => h.id);
  const identifiers = [
    ['student name', 'meera', 'students', 'stu-1'], ['student ID', 'stu-1', 'students', 'stu-1'], ['registered email (student)', 'meera.rao@college', 'students', 'stu-1'],
    ['registered email (company)', 'hr@banyan', 'companies', 'com-1'], ['company name', 'banyan sys', 'companies', 'com-1'], ['company ID', 'com-1', 'companies', 'com-1'],
    ['challenge title', 'dashboard', 'challenges', 'cha-1'], ['challenge ID', 'cha-1', 'challenges', 'cha-1'], ['request ID', 'req-1', 'contactRequests', 'req-1'],
    ['Submission ID', 'osf-find0001', 'submissions', 'OSF-FIND0001'], ['Submission ID prefix', 'OSF-FIND', 'submissions', 'OSF-FIND0001'],
  ];
  for (const [label, q, group, id] of identifiers) assert.deepEqual(await hits(q, group), [id], label);

  const all = await search('e');
  assert.equal(all.limitPerType, 10);
  for (const hit of Object.values(all.results).flat()) assert.deepEqual(Object.keys(hit).sort(), ['id', 'label', 'state', 'type']);
  assert.equal(JSON.stringify(all).includes('PRIVATE'), false);

  // A draft is never matched by title, and by ID it says only that it is restricted.
  assert.deepEqual(await hits('telemetry', 'challenges'), ['cha-1']);
  assert.deepEqual((await search('cha-2')).results.challenges, [{ type: 'CHALLENGE', id: 'cha-2', label: null, state: 'RESTRICTED' }]);

  // Regular-expression characters are plain text.
  for (const q of ['.*', 'M.era', '(', '[a-z]+']) assert.equal(Object.values((await search(q)).results).flat().length, 0, q);

  // The cap is stated, and an exact ID is not crowded out by name matches.
  await db.collection('students').insertMany(Array.from({ length: 12 }, (_, i) => ({ _id: `many-${i}`, account_id: `many-acc-${i}`, full_name: `Same Name ${i} stu-9` })));
  await db.collection('students').insertOne({ _id: 'stu-9', account_id: 'acc-9', full_name: 'Zed Last' });
  const capped = await search('stu-9');
  assert.deepEqual([capped.results.students.length, capped.truncated.students, capped.results.students[0].id], [10, true, 'stu-9']);

  // A whole email finds its owner first, however many other addresses contain it.
  await db.collection('student_users').insertMany(Array.from({ length: 14 }, (_, i) => ({ _id: `a-${i}`, email: `x${i}ann@mail.example` })));
  await db.collection('students').insertMany(Array.from({ length: 14 }, (_, i) => ({ _id: `ann-${i}`, account_id: `a-${i}`, full_name: `Aaa ${i}` })));
  await db.collection('student_users').insertOne({ _id: 'z-ann', email: 'ann@mail.example' });
  await db.collection('students').insertOne({ _id: 'the-ann', account_id: 'z-ann', full_name: 'Zzz Ann' });
  const byEmail = await search('ann@mail.example');
  assert.deepEqual([byEmail.results.students[0].id, byEmail.truncated.students], ['the-ann', true]);

  assert.equal((await api('/support/search', { cookie })).status, 400);
  assert.equal((await api('/support/search?q=a&q=b', { cookie })).status, 400);
  assert.equal((await api('/support/search?q=meera')).status, 401);
});
