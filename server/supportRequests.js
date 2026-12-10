import express from 'express';
import { InputError } from './validation.js';
import { dateFilter } from './analytics.js';
import { sendSubmissionFile } from './platform.js';
import { contactRequestView } from './contactRequests.js';
import { linkResolver } from './supportLinks.js';

// Contact & Investigation Panel §3B and §4: the request list and one request, read only. There is no status
// field and no way to change a request.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const RECENT_REQUESTS = 5;

export function queryText(query, key) {
  const value = query[key];
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > 150) throw new InputError('Invalid filter.', 400, { fields: { [key]: 'Use a single short value.' } });
  return value.trim();
}

function listFilter(query) {
  const type = queryText(query, 'requesterType'), challengeId = queryText(query, 'challengeId'), submissionId = queryText(query, 'submissionId');
  if (type && !['STUDENT', 'COMPANY'].includes(type)) throw new InputError('Choose a valid requester type.', 400, { fields: { requesterType: 'Choose STUDENT or COMPANY.' } });
  return { ...dateFilter({ from: queryText(query, 'from'), to: queryText(query, 'to') }, 'created_at'),
    ...(type ? { requester_type: type } : {}), ...(challengeId ? { challenge_id: challengeId } : {}), ...(submissionId ? { submission_id: submissionId.toUpperCase() } : {}) };
}

// The list carries the §3B list fields; description and attachments are read by opening a request.
export const requestSummary = (request, links) => {
  const { description: _description, attachments: _attachments, ...summary } = contactRequestView(request);
  return { ...summary, links };
};

export function createSupportRequestRouter({ conn, supportAuth }) {
  const r = express.Router(), requests = conn.db.collection('contact_requests');
  const one = async id => {
    const found = await requests.findOne({ _id: id });
    if (!found) throw new InputError('Contact request not found.', 404);
    return found;
  };

  // §3A: the total, the split by requester type and the latest requests. Search, the fourth bullet, is its own route.
  r.get('/support/overview', supportAuth, route(async (_req, res) => {
    const [total, student, company, recent] = await Promise.all([
      requests.countDocuments({}), requests.countDocuments({ requester_type: 'STUDENT' }), requests.countDocuments({ requester_type: 'COMPANY' }),
      requests.find({}).sort({ created_at: -1, _id: 1 }).limit(RECENT_REQUESTS).toArray(),
    ]);
    const links = await linkResolver(conn.db, recent);
    res.json({ totalRequests: total, byRequesterType: { STUDENT: student, COMPANY: company }, recentRequests: recent.map(row => requestSummary(row, links(row))) });
  }));

  r.get('/support/contact-requests', supportAuth, route(async (req, res) => {
    const filter = listFilter(req.query);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1), limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const [total, rows] = await Promise.all([requests.countDocuments(filter),
      requests.find(filter).sort({ created_at: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).toArray()]);
    const links = await linkResolver(conn.db, rows);
    res.json({ requests: rows.map(row => requestSummary(row, links(row))), total, page, limit });
  }));

  r.get('/support/contact-requests/:id', supportAuth, route(async (req, res) => {
    const found = await one(req.params.id), links = await linkResolver(conn.db, [found]);
    res.json({ request: { ...contactRequestView(found), links: links(found) } });
  }));

  // Same file serving as submission files: the stored name is checked and no server path is exposed.
  r.get('/support/contact-requests/:id/attachments/:attachmentId', supportAuth, route(async (req, res) => {
    const attachment = (await one(req.params.id)).attachments?.find(a => a.id === req.params.attachmentId);
    sendSubmissionFile(res, attachment);
  }));
  return r;
}
