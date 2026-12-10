import express from 'express';
import { InputError } from './validation.js';
import { newId } from './security.js';
import { removeUpload, storeUpload, uploadBody } from './platform.js';

// Contact & Investigation Panel §3B and §5.1: students and companies submit requests from their own
// dashboards; the panel reads them. There is deliberately no status field and no route that edits a
// request after it is created ("Do not provide controls to edit the original request or change its status").
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const MAX_CONTACT_ATTACHMENTS = 1; // the same count a submission keeps; size and types are shared too
const TEXT = [['subject', 'Subject', 200], ['description', 'Description', 5000]];
const LINKS = { studentId: 'student_id', companyId: 'company_id', challengeId: 'challenge_id', submissionId: 'submission_id' };

const attachmentView = a => ({ id: a.id, name: a.original_name, mimeType: a.mime_type, sizeBytes: a.size_bytes, uploadedAt: a.created_at });
export const contactRequestView = d => ({ id: d._id, requesterType: d.requester_type, requesterName: d.requester_name, requesterEmail: d.requester_email,
  subject: d.subject, description: d.description, createdAt: d.created_at, studentId: d.student_id, companyId: d.company_id,
  challengeId: d.challenge_id, submissionId: d.submission_id, attachments: (d.attachments || []).map(attachmentView) });

function contactInput(body) {
  const fields = {}, values = {};
  for (const [key, label, max] of TEXT) {
    const text = typeof body?.[key] === 'string' ? body[key].trim() : '';
    if (!text) fields[key] = `Enter the ${key}.`;
    else if (text.length > max) fields[key] = `${label} must be ${max} characters or fewer.`;
    else values[key] = text;
  }
  for (const [key, column] of Object.entries(LINKS)) {
    const raw = body?.[key] ?? '';
    if (typeof raw !== 'string' || raw.trim().length > 64) fields[key] = 'Supply a valid ID.';
    // The Submission ID is the code shown to people (OSF-XXXXXXXX), not an internal key.
    else values[column] = (key === 'submissionId' ? raw.trim().toUpperCase() : raw.trim()) || null;
  }
  return { fields, values };
}

// A link is accepted only when the record belongs to the requester. Unknown and foreign IDs get the
// same message, so this cannot be used to discover whether someone else's record exists.
async function unownedLinks(db, who, values, opts) {
  const C = name => db.collection(name), one = (name, filter) => C(name).findOne(filter, { ...opts, projection: { _id: 1 } });
  const ids = async (name, filter) => (await C(name).find(filter, { ...opts, projection: { _id: 1 } }).toArray()).map(d => d._id);
  const challengeIds = who.type === 'COMPANY' ? await ids('challenges', { company_id: who.companyId })
    : (await C('applications').find({ student_id: who.studentId ?? '' }, { ...opts, projection: { challenge_id: 1 } }).toArray()).map(a => a.challenge_id);
  const ownApplication = { challenge_id: { $in: challengeIds }, ...(who.type === 'STUDENT' ? { student_id: who.studentId ?? '' } : {}) };
  const owns = {
    student_id: async id => who.type === 'STUDENT' ? id === who.studentId : Boolean(await one('applications', { ...ownApplication, student_id: id })),
    company_id: async id => who.type === 'COMPANY' ? id === who.companyId : Boolean(await one('challenges', { _id: { $in: challengeIds }, company_id: id })),
    // A student may name any challenge that exists: "I cannot apply to this one" is a support request too.
    challenge_id: async id => who.type === 'STUDENT' ? Boolean(await one('challenges', { _id: id })) : challengeIds.includes(id),
    submission_id: async code => {
      const submission = await C('submissions').findOne({ submission_code: code, submitted_at: { $ne: null } }, { ...opts, projection: { application_id: 1 } });
      return Boolean(submission && await one('applications', { ...ownApplication, _id: submission.application_id }));
    },
  };
  const fields = {};
  for (const [key, column] of Object.entries(LINKS)) {
    if (values[column] && !await owns[column](values[column])) fields[key] = 'This ID is not linked to your account.';
  }
  return fields;
}

export function createContactRequestRouter({ conn, governance: g, companyAuth, studentAuth }) {
  const r = express.Router(), db = conn.db, requests = db.collection('contact_requests');
  r.use(['/student/contact-requests', '/company/contact-requests'], (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

  // The requester's identity and registered email always come from the session, never from the body.
  const sides = {
    student: { type: 'STUDENT', guard: studentAuth, ownerId: req => req.student.account_id, actorId: req => req.student.student_id ?? req.student.account_id,
      async who(req, opts) {
        const profile = req.student.student_id && await db.collection('students').findOne({ _id: req.student.student_id }, { ...opts, projection: { full_name: 1 } });
        // A student with no profile yet is named by their registered email, so the request is never nameless.
        return { type: 'STUDENT', studentId: req.student.student_id ?? null, name: profile?.full_name || req.student.email, email: req.student.email };
      } },
    company: { type: 'COMPANY', guard: companyAuth, ownerId: req => req.session.company_id, actorId: req => req.session.account_id,
      async who(req, opts) {
        const company = await db.collection('companies').findOne({ _id: req.session.company_id }, { ...opts, projection: { company_name: 1, email: 1 } });
        if (!company) throw new InputError('Company profile not found.', 404);
        return { type: 'COMPANY', companyId: company._id, name: company.company_name, email: company.email };
      } },
  };

  for (const [role, side] of Object.entries(sides)) {
    const actor = req => ({ role, id: side.actorId(req) });
    const mine = req => ({ requester_type: side.type, requester_id: side.ownerId(req) });

    r.post(`/${role}/contact-requests`, side.guard, route(async (req, res) => {
      const { fields, values } = contactInput(req.body);
      const saved = await g.transaction(async opts => {
        const who = await side.who(req, opts);
        const problems = { ...fields, ...await unownedLinks(db, who, values, opts) };
        if (Object.keys(problems).length) throw new InputError('Fix the highlighted fields and submit again.', 400, { fields: problems });
        const doc = { _id: newId(), ...mine(req), requester_name: who.name, requester_email: who.email, ...values, attachments: [], created_at: new Date().toISOString() };
        await requests.insertOne(doc, opts);
        await g.audit(actor(req), 'contact_request.create', doc._id, { new_value: { requester_type: side.type,
          ...Object.fromEntries(Object.values(LINKS).map(column => [column, doc[column]])) } }, opts);
        return doc;
      });
      res.status(201).json({ request: contactRequestView(saved) });
    }));

    r.get(`/${role}/contact-requests`, side.guard, route(async (req, res) => {
      const rows = await requests.find(mine(req)).sort({ created_at: -1, _id: 1 }).limit(100).toArray();
      res.json({ requests: rows.map(contactRequestView) });
    }));

    // Supporting attachment: added by the requester to their own request, never replaced.
    r.put(`/${role}/contact-requests/:id/attachment`, side.guard, uploadBody, route(async (req, res) => {
      const filter = { _id: req.params.id, ...mine(req) }, taken = () => new InputError('This request already has its supporting attachment.', 409);
      const found = await requests.findOne(filter, { projection: { attachments: 1 } });
      if (!found) throw new InputError('Contact request not found.', 404);
      if (found.attachments.length >= MAX_CONTACT_ATTACHMENTS) throw taken();
      const file = await storeUpload(req);
      const attachment = { id: newId(), storage_key: file.storageKey, original_name: file.originalName, mime_type: file.mimeType, size_bytes: file.sizeBytes, created_at: new Date().toISOString() };
      try {
        await g.transaction(async opts => {
          const hit = await requests.updateOne({ ...filter, [`attachments.${MAX_CONTACT_ATTACHMENTS - 1}`]: { $exists: false } }, { $push: { attachments: attachment } }, opts);
          if (!hit.modifiedCount) throw taken();
          await g.audit(actor(req), 'contact_request.attach', filter._id, { new_value: { attachment_id: attachment.id } }, opts);
        });
      } catch (error) { await removeUpload(file.storageKey); throw error; }
      res.status(201).json({ attachment: attachmentView(attachment) });
    }));
  }
  return r;
}
