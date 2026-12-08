// The one eligibility rule (FRD sections 1-3, decision D1), four conditions. Used by GET .../eligibility to explain the
// button state and by the accept endpoint, inside its transaction, to enforce it. Never trust the client.
export const ELIGIBILITY_REASONS = Object.freeze({
  PROFILE_INCOMPLETE: 'Complete your profile before accepting a challenge.',
  CHALLENGE_UNAVAILABLE: 'This challenge is not open for acceptance right now.',
  ALREADY_ACCEPTED: 'You already have this challenge. Open it from My challenges.',
  CAPACITY_REACHED: 'This challenge has reached its participant limit.',
  ACCOUNT_INACTIVE: 'Your student account is not active.',
});

export async function challengeEligibility(db, challengeId, studentId, opts = {}) {
  const C = name => db.collection(name), now = Date.now();
  const deny = (code, more = {}) => ({ eligible: false, code, reason: ELIGIBILITY_REASONS[code], ...more });
  if (!studentId) return deny('PROFILE_INCOMPLETE');
  // 1. Published, company approved and active, application window open, final deadline ahead.
  const c = await C('challenges').findOne({ _id: challengeId }, opts);
  const company = c && await C('companies').findOne({ _id: c.company_id }, opts);
  const open = c && now >= Date.parse(c.application_opens_at) && now <= Date.parse(c.application_closes_at) && Date.parse(c.overall_deadline) > now;
  if (!c || c.status !== 'PUBLISHED' || company?.approval_status !== 'APPROVED' || company.suspended_at || !open) return deny('CHALLENGE_UNAVAILABLE');
  // 2. No application for this challenge yet (a legacy PENDING one may still be accepted by its student).
  const existing = await C('applications').findOne({ challenge_id: challengeId, student_id: studentId }, opts);
  if (existing && existing.status !== 'PENDING') return deny('ALREADY_ACCEPTED', { applicationId: existing._id });
  // 3. Candidate limit not reached.
  if ((c.accepted_count || 0) >= c.candidate_count) return deny('CAPACITY_REACHED');
  // 4. Active, unsuspended student account. (No assessment gate: attempts carry no pass/fail and assessments
  //    are company-owned, which contradicts the OSF-led model.)
  const profile = await C('students').findOne({ _id: studentId }, opts);
  const account = profile && await C('student_users').findOne({ _id: profile.account_id }, opts);
  if (!account || account.account_status !== 'ACTIVE') return deny('ACCOUNT_INACTIVE');
  return { eligible: true, code: 'ELIGIBLE', reason: 'You can accept this challenge.', challenge: c, existing };
}

// Public shape: never echo internal documents.
export const eligibilityView = ({ eligible, code, reason, applicationId }) => ({ eligible, code, reason, ...(applicationId ? { applicationId } : {}) });
