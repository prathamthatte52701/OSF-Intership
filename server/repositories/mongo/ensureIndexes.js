// Defines every index (the single source of truth for the schema; there are no migrations). Idempotent: safe to run on every startup.
// Documents keep the SQL column names; `_id` holds the SQL `id` string.
// Case-insensitive uniqueness (SQL `COLLATE NOCASE`) uses a strength-2 collation; queries must pass the same collation.
export const NOCASE = { locale: 'en', strength: 2 };

export async function ensureIndexes(db) {
  const idx = (name, specs) => db.collection(name).createIndexes(specs);
  await idx('registration_logos',[{key:{expires_at_date:1},expireAfterSeconds:0,name:'registration_logo_ttl'}]);
  await idx('companies', [{ key: { approval_status: 1, created_at: -1 }, name: 'company_approval_idx' }, { key: { duplicate_name_key: 1 }, name: 'company_duplicate_name_idx' }]);
  await idx('admin_users', [{ key: { email: 1 }, unique: true, name: 'admin_email_uq' }]);
  await idx('admin_sessions', [{ key: { token_hash: 1 }, unique: true, name: 'admin_token_uq' }, { key: { expires_at_date: 1 }, expireAfterSeconds: 0, name: 'admin_session_ttl' }, { key: { admin_id: 1 }, name: 'admin_sessions_owner_idx' }]);
  await idx('support_sessions', [{ key: { token_hash: 1 }, unique: true, name: 'support_token_uq' }, { key: { expires_at_date: 1 }, expireAfterSeconds: 0, name: 'support_session_ttl' }, { key: { admin_id: 1 }, name: 'support_sessions_owner_idx' }]);
  await idx('admin_login_challenges', [{ key: { token_hash: 1 }, unique: true, name: 'admin_login_challenge_token_uq' }, { key: { expires_at_date: 1 }, expireAfterSeconds: 0, name: 'admin_login_challenge_ttl' }]);
  await idx('approval_history', [{ key: { company_id: 1, created_at: -1 }, name: 'approval_history_idx' }]);
  await idx('audit_logs', [{ key: { created_at: -1 }, name: 'audit_time_idx' }]);
  await idx('notifications', [{ key: { role: 1, account_id: 1, created_at: -1 }, name: 'notification_owner_idx' }, { key: { role: 1, account_id: 1, created_at: -1, _id: 1 }, name: 'notification_cursor_idx' }, { key: { role: 1, account_id: 1, read_at: 1 }, name: 'notification_unread_idx' }]);
  await idx('private_data_requests', [{ key: { company_id: 1, student_id: 1 }, unique: true, partialFilterExpression: { pending: true }, name: 'private_request_pending_uq' }, { key: { student_id: 1, created_at: -1 }, name: 'private_request_student_idx' }]);
  await idx('private_data_grants', [{ key: { company_id: 1, student_id: 1, active: 1 }, name: 'private_grant_scope_idx' }]);
  await idx('announcements', [{ key: { challenge_id: 1, created_at: -1 }, name: 'announcements_challenge_idx' }]);
  await idx('evaluations', [{ key: { challenge_id: 1, publication_status: 1, weighted_total: -1 }, name: 'evaluation_ranking_idx' }]);
  await idx('companies', [{ key: { email: 1 }, unique: true, collation: NOCASE, name: 'companies_email_uq' }]);
  await idx('users', [
    { key: { company_id: 1 }, unique: true, name: 'users_company_uq' },
    { key: { user_id: 1 }, unique: true, collation: NOCASE, name: 'users_user_id_uq' },
    { key: { setup_token_hash: 1 }, sparse: true, name: 'users_setup_token_idx' },
  ]);
  await idx('otp_challenges', [{ key: { company_id: 1 }, unique: true, name: 'otp_company_uq' }]);
  // TTL: Mongo deletes the doc when `expires_at_date` passes (checked ~every 60s). Reads still compare `expires_at` (ms).
  await idx('sessions', [
    { key: { token_hash: 1 }, unique: true, name: 'sessions_token_uq' },
    { key: { expires_at_date: 1 }, expireAfterSeconds: 0, name: 'sessions_ttl' },
  ]);

  // Student side (sessions TTL mirrors company sessions). Defined now so the collections are ready when those routes are ported.
  await idx('student_users', [{ key: { email: 1 }, unique: true, collation: NOCASE, name: 'student_users_email_uq' }]);
  await idx('student_otp_challenges', [{ key: { student_user_id: 1 }, unique: true, name: 'student_otp_uq' }]);
  await idx('student_sessions', [
    { key: { token_hash: 1 }, unique: true, name: 'student_sessions_token_uq' },
    { key: { student_user_id: 1 }, name: 'student_sessions_user_idx' },
    { key: { expires_at_date: 1 }, expireAfterSeconds: 0, name: 'student_sessions_ttl' },
  ]);
  await idx('students', [
    { key: { account_id: 1 }, unique: true, name: 'students_account_uq' },
    { key: { college: 1 }, collation: NOCASE, name: 'students_college_idx' },
  ]);
  await idx('student_skills', [
    { key: { student_id: 1, skill: 1 }, unique: true, collation: NOCASE, name: 'student_skills_student_skill_uq' },
    { key: { skill: 1 }, collation: NOCASE, name: 'student_skills_skill_idx' },
  ]);
  await idx('student_projects', [{ key: { student_id: 1, created_at: -1 }, name: 'student_projects_student_idx' }]);
  await idx('challenges', [
    { key: { company_id: 1, created_at: -1 }, name: 'challenges_company_idx' },
    { key: { status: 1, application_opens_at: 1, application_closes_at: 1 }, name: 'challenges_public_window_idx' },
  ]);
  await idx('applications', [
    { key: { assigned_evaluator_id: 1, status: 1, updated_at: -1, _id: 1 }, name: 'applications_evaluator_queue_idx' },
    { key: { challenge_id: 1, student_id: 1 }, unique: true, name: 'applications_challenge_student_uq' },
    { key: { student_id: 1, applied_at: -1 }, name: 'applications_student_idx' },
    { key: { challenge_id: 1, applied_at: -1 }, name: 'applications_challenge_idx' },
    { key: { status: 1, individual_deadline: 1 }, name: 'applications_deadline_idx' },
  ]);
  await idx('submissions', [{ key: { application_id: 1 }, unique: true, name: 'submissions_application_uq' }, { key: { submission_code: 1 }, unique: true, partialFilterExpression: { submission_code: { $type: 'string' } }, name: 'submissions_code_uq' }]);
  await idx('cross_questions', [{ key: { application_id: 1, round: 1 }, unique: true, name: 'cross_questions_round_uq' }, { key: { student_id: 1 }, name: 'cross_questions_student_idx' }]);
  await idx('osf_evaluations', [{ key: { application_id: 1 }, unique: true, name: 'osf_evaluations_application_uq' }, { key: { challenge_id: 1, total: -1 }, name: 'osf_evaluations_challenge_total_idx' }]);
  await idx('osf_score_revisions', [{ key: { application_id: 1, revision: -1 }, unique: true, name: 'osf_score_history_revision_uq' }]);
  await idx('submission_versions', [{ key: { application_id: 1, version: 1 }, unique: true, name: 'submission_versions_app_version_uq' }]);
  await idx('submission_files', [{ key: { storage_key: 1 }, unique: true, name: 'submission_files_key_uq' }, { key: { application_id: 1 }, name: 'submission_files_app_idx' }]);
  await idx('evaluations', [{ key: { application_id: 1 }, unique: true, name: 'evaluations_application_uq' }]);
  await idx('skill_assessments', [{ key: { company_id: 1, created_at: -1 }, name: 'assessments_company_idx' }, { key: { status: 1, related_skill: 1 }, collation: NOCASE, name: 'assessments_public_idx' }]);
  await idx('skill_assessment_questions', [{ key: { assessment_id: 1, question_order: 1 }, unique: true, name: 'questions_order_uq' }]);
  // One attempt per student per assessment.
  await idx('skill_assessment_attempts', [
    { key: { assessment_id: 1, student_id: 1 }, unique: true, name: 'attempts_assessment_student_uq' },
    { key: { student_id: 1, started_at: -1 }, name: 'attempts_student_idx' },
  ]);
  // Contact requests: newest-first listing, a requester's own list, and lookup by any linked record.
  await idx('contact_requests', [
    { key: { created_at: -1, _id: 1 }, name: 'contact_requests_time_idx' },
    { key: { requester_type: 1, requester_id: 1, created_at: -1 }, name: 'contact_requests_requester_idx' },
    ...['student_id', 'company_id', 'challenge_id', 'submission_id'].map(column => ({ key: { [column]: 1 }, partialFilterExpression: { [column]: { $type: 'string' } }, name: `contact_requests_${column}_idx` })),
  ]);
  await idx('saved_students', [{ key: { company_id: 1, student_id: 1 }, unique: true, name: 'saved_company_student_uq' }, { key: { student_id: 1 }, name: 'saved_student_idx' }]);
}
