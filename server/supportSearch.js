import express from 'express';
import { InputError } from './validation.js';
import { escaped } from './osfEvaluation.js';
import { queryText } from './supportRequests.js';
import { isRestrictedChallenge, NEVER_PUBLISHED, PUBLICATION_FIELDS } from './supportLinks.js';

// Contact & Investigation Panel §4: one search over student name, student ID, registered email, company name,
// company ID, challenge title, challenge ID, request ID and Submission ID. A hit carries only what is needed to
// open the record; opening it is subject to the same permissions as any other route.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const SEARCH_LIMIT_PER_TYPE = 10;
const EMAIL_ACCOUNT_LIMIT = 1000;

export function createSupportSearchRouter({ conn, supportAuth }) {
  const r = express.Router(), C = name => conn.db.collection(name);

  // The exact-ID match comes first, so name matches can never crowd it out of the capped list.
  async function find(name, { exact, partial, projection, sort }) {
    const [first, rest] = await Promise.all([C(name).find(exact, { projection }).toArray(),
      partial ? C(name).find(partial, { projection }).sort(sort).limit(SEARCH_LIMIT_PER_TYPE + 1).toArray() : []]);
    const all = [...new Map([...first, ...rest].map(row => [row._id, row])).values()];
    return { rows: all.slice(0, SEARCH_LIMIT_PER_TYPE), truncated: all.length > SEARCH_LIMIT_PER_TYPE };
  }

  r.get('/support/search', supportAuth, route(async (req, res) => {
    const q = queryText(req.query, 'q');
    if (!q) throw new InputError('Enter a name, email or ID to search.', 400, { fields: { q: 'Enter a name, email or ID.' } });
    const text = { $regex: escaped(q), $options: 'i' };
    // A whole email address is an exact match, found first however many addresses merely contain it.
    const wholeEmail = { $regex: `^${escaped(q)}$`, $options: 'i' };
    const accountIds = async (filter, limit) => (await C('student_users').find({ email: filter }, { projection: { _id: 1 } }).sort({ _id: 1 }).limit(limit).toArray()).map(a => a._id);
    const [owners, accounts] = await Promise.all([accountIds(wholeEmail, SEARCH_LIMIT_PER_TYPE), accountIds(text, EMAIL_ACCOUNT_LIMIT)]);
    const submitted = { submitted_at: { $ne: null } };
    const found = {
      students: await find('students', { exact: { $or: [{ _id: q }, { account_id: { $in: owners } }] }, partial: { $or: [{ full_name: text }, { account_id: { $in: accounts } }] }, projection: { full_name: 1 }, sort: { full_name: 1, _id: 1 } }),
      companies: await find('companies', { exact: { $or: [{ _id: q }, { email: wholeEmail }] }, partial: { $or: [{ company_name: text }, { email: text }] }, projection: { company_name: 1 }, sort: { company_name: 1, _id: 1 } }),
      // A never-published challenge is reachable by its ID only, and even then only as restricted.
      challenges: await find('challenges', { exact: { _id: q }, partial: { role_title: text, $nor: [NEVER_PUBLISHED] }, projection: { role_title: 1, ...PUBLICATION_FIELDS }, sort: { role_title: 1, _id: 1 } }),
      submissions: await find('submissions', { exact: { submission_code: q.toUpperCase(), ...submitted }, partial: { submission_code: { $regex: `^${escaped(q)}`, $options: 'i' }, ...submitted }, projection: { submission_code: 1, project_title: 1 }, sort: { submission_code: 1 } }),
      contactRequests: await find('contact_requests', { exact: { _id: q }, partial: { requester_email: text }, projection: { subject: 1 }, sort: { created_at: -1, _id: 1 } }),
    };
    const hit = (type, id, label, restricted = false) => restricted ? { type, id, label: null, state: 'RESTRICTED' } : { type, id, label: label ?? null, state: 'RESOLVED' };
    const view = {
      students: found.students.rows.map(s => hit('STUDENT', s._id, s.full_name)),
      companies: found.companies.rows.map(c => hit('COMPANY', c._id, c.company_name)),
      challenges: found.challenges.rows.map(c => hit('CHALLENGE', c._id, c.role_title, isRestrictedChallenge(c))),
      submissions: found.submissions.rows.map(s => hit('SUBMISSION', s.submission_code, s.project_title)),
      contactRequests: found.contactRequests.rows.map(x => hit('CONTACT_REQUEST', x._id, x.subject)),
    };
    res.json({ query: q, limitPerType: SEARCH_LIMIT_PER_TYPE, results: view, truncated: Object.fromEntries(Object.entries(found).map(([key, value]) => [key, value.truncated])) });
  }));
  return r;
}
