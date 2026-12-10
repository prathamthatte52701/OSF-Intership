// Contact & Investigation Panel §4: "Show clear messages when a record is unavailable, not linked, restricted or
// not found." Every linked ID the panel receives says which of these it is.

// §3D grants the company's published challenges. One that was never published is the one linked record this role may
// not open: a draft, or a draft the company archived (a single status change and nobody ever accepted it).
export const isRestrictedChallenge = challenge => challenge?.status === 'DRAFT'
  || challenge?.status === 'ARCHIVED' && (challenge.status_revision ?? 0) <= 1 && !challenge.accepted_count;
// The same rule as a query, and the fields the function above needs.
export const NEVER_PUBLISHED = Object.freeze({ $or: [{ status: 'DRAFT' }, { status: 'ARCHIVED', status_revision: { $in: [null, 0, 1] }, accepted_count: { $in: [null, 0] } }] });
export const PUBLICATION_FIELDS = Object.freeze({ status: 1, status_revision: 1, accepted_count: 1 });

const state = (id, record, name, restricted = false) => !id ? { id: null, state: 'NOT_LINKED' }
  : !record ? { id, state: 'NOT_FOUND' }
    : restricted ? { id, state: 'RESTRICTED' }
      : { id, state: 'RESOLVED', name: name ?? null };

// Resolves the links of a page of contact requests with one query per record type.
export async function linkResolver(db, requests) {
  const find = (name, key, values, projection, extra = {}) => db.collection(name).find({ [key]: { $in: [...new Set(values.filter(Boolean))] }, ...extra }, { projection }).toArray();
  const by = (rows, key = '_id') => new Map(rows.map(row => [row[key], row]));
  const ofType = type => requests.filter(r => r.requester_type === type).map(r => r.requester_id);
  const [students, profiles, companies, challenges, submissions] = await Promise.all([
    find('students', '_id', requests.map(r => r.student_id), { full_name: 1 }).then(by),
    find('students', 'account_id', ofType('STUDENT'), { full_name: 1, account_id: 1 }).then(rows => by(rows, 'account_id')),
    find('companies', '_id', [...requests.map(r => r.company_id), ...ofType('COMPANY')], { company_name: 1 }).then(by),
    find('challenges', '_id', requests.map(r => r.challenge_id), { role_title: 1, ...PUBLICATION_FIELDS }).then(by),
    find('submissions', 'submission_code', requests.map(r => r.submission_id), { submission_code: 1, project_title: 1 }, { submitted_at: { $ne: null } }).then(rows => by(rows, 'submission_code')),
  ]);
  return request => {
    const student = students.get(request.student_id), company = companies.get(request.company_id), challenge = challenges.get(request.challenge_id), submission = submissions.get(request.submission_id);
    // The requester's own record, so the panel can open it even when the request names no link.
    const own = request.requester_type === 'STUDENT' ? profiles.get(request.requester_id) : companies.get(request.requester_id);
    return {
      requester: own ? { id: own._id, state: 'RESOLVED', name: own.full_name ?? own.company_name ?? null } : { id: null, state: 'NOT_FOUND' },
      student: state(request.student_id, student, student?.full_name),
      company: state(request.company_id, company, company?.company_name),
      challenge: state(request.challenge_id, challenge, challenge?.role_title, isRestrictedChallenge(challenge)),
      submission: state(request.submission_id, submission, submission?.project_title),
    };
  };
}
