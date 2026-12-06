import { newId, newSecret, sha256 } from '../security.js';

export async function workflowFixture(db) {
  const company = newId(), user = newId(), student = newId(), account = newId(), admin = newId(), challenge = newId(), application = newId();
  const ts = new Date().toISOString();
  await db.collection('companies').insertOne({ _id: company, company_name: 'Workflow Company', email: `${company}@example.test`, approval_status: 'APPROVED', status: 'VERIFIED', created_at: ts });
  await db.collection('users').insertOne({ _id: user, company_id: company, user_id: `OSF-${user}`, email_verified: 1, password_setup_status: 'COMPLETED' });
  await db.collection('student_users').insertOne({ _id: account, email: `${account}@example.test`, email_verified: 1, account_status: 'ACTIVE' });
  await db.collection('students').insertOne({ _id: student, account_id: account, full_name: 'Workflow Student', profile_visible: 1 });
  await db.collection('admin_users').insertOne({ _id: admin, email: `${admin}@example.test`, account_status: 'ACTIVE' });
  const cookies = {};
  for (const [role, collection, owner, name] of [['company', 'sessions', { user_id: user }, 'osf_session'], ['student', 'student_sessions', { student_user_id: account }, 'osf_student_session'], ['admin', 'admin_sessions', { admin_id: admin }, 'osf_admin_session']]) {
    const token = newSecret();
    await db.collection(collection).insertOne({ _id: newId(), ...owner, token_hash: sha256(token), expires_at: Date.now() + 3600000 });
    cookies[`${role}Cookie`] = `${name}=${token}`;
  }
  await db.collection('challenges').insertOne({ _id: challenge, company_id: company, role_title: 'Workflow challenge', task_description: 'Build and document a useful application.', required_skills: ['Node'], challenge_type: 'HIRING', status: 'PUBLISHED', accepted_count: 1, candidate_count: 5, individual_task_duration_days: 2, overall_deadline: new Date(Date.now() + 5 * 86400000).toISOString(), application_opens_at: new Date(Date.now() - 86400000).toISOString(), application_closes_at: new Date(Date.now() + 86400000).toISOString(), evaluation_criteria: [{ id: '1', name: 'Quality', maximumMarks: 10, weightage: 100 }], allowed_submission_formats: ['LINK', 'TXT'], created_at: ts, updated_at: ts });
  await db.collection('applications').insertOne({ _id: application, challenge_id: challenge, student_id: student, status: 'ACCEPTED', applied_at: ts, started_at: null, individual_deadline: null });
  return { company, user, student, account, admin, challenge, application, ...cookies };
}
