import express from 'express';
import { InputError } from './validation.js';
import { COMPANY_STAGE_STATUSES } from './applicationStatus.js';
import { osfOnly } from './sessions.js';
import { requireRole } from './governance.js';

// FRD section 9, decision D2: OSF records everything about the company stage. The company name is shown to
// the student only after OSF authorises disclosure (default hidden). Statuses move through the status helper.
const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const KEYS = ['companyDisclosed', 'discussionDetails', 'opportunityDetails'];

// The student's view of the company stage; null outside it.
export function companyEvaluationView(application, companyName) {
  if (!COMPANY_STAGE_STATUSES.includes(application.status)) return null;
  const disclosed = application.company_disclosed === true;
  return { status: application.status, companyDisclosed: disclosed, companyName: disclosed ? companyName ?? null : null,
    discussion: application.discussion_details || null, opportunity: application.status === 'SELECTED' ? application.opportunity_details || null : null };
}

function stageInput(body) {
  const fields = {}, out = {};
  const keys = Object.keys(body || {});
  if (!keys.length) throw new InputError('Change at least one company-stage setting.', 400);
  for (const key of keys) if (!KEYS.includes(key)) fields[key] = 'This setting does not exist.';
  if ('companyDisclosed' in body) { if (typeof body.companyDisclosed !== 'boolean') fields.companyDisclosed = 'Choose whether the company name is shown.'; else out.company_disclosed = body.companyDisclosed; }
  for (const [key, column] of [['discussionDetails', 'discussion_details'], ['opportunityDetails', 'opportunity_details']]) {
    if (!(key in body)) continue;
    const v = body[key];
    if (typeof v !== 'string' || v.trim().length > 2000) fields[key] = 'Use text of 2000 characters or fewer.';
    else out[column] = v.trim() || null;
  }
  if (Object.keys(fields).length) throw new InputError('Fix the highlighted fields and save again.', 400, { fields });
  return out;
}

export function createCompanyStageRouter({ conn, governance: g, adminAuth }) {
  const r = express.Router(), C = name => conn.db.collection(name);
  r.get('/admin/company-evaluations', osfOnly, adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req,res)=>{
    const filter={ status: { $in: COMPANY_STAGE_STATUSES } };
    if(req.query.status&&COMPANY_STAGE_STATUSES.includes(req.query.status)) filter.status=req.query.status;
    if(req.query.challengeId) filter.challenge_id=String(req.query.challengeId);
    const apps=await C('applications').find(filter).sort({updated_at:-1,_id:1}).limit(250).toArray();
    const challenges=new Map((await C('challenges').find({_id:{$in:[...new Set(apps.map(a=>a.challenge_id))]}},{projection:{role_title:1,company_id:1}}).toArray()).map(c=>[c._id,c]));
    const companies=new Map((await C('companies').find({_id:{$in:[...new Set([...challenges.values()].map(c=>c.company_id))]}},{projection:{company_name:1}}).toArray()).map(c=>[c._id,c.company_name]));
    const students=new Map((await C('students').find({_id:{$in:[...new Set(apps.map(a=>a.student_id))]}},{projection:{full_name:1}}).toArray()).map(s=>[s._id,s.full_name]));
    res.json({rows:apps.map(a=>({id:a._id,studentName:students.get(a.student_id)||null,challengeId:a.challenge_id,challengeTitle:challenges.get(a.challenge_id)?.role_title||null,company:companies.get(challenges.get(a.challenge_id)?.company_id)||null,status:a.status,updatedAt:a.updated_at||a.status_changed_at||null,companyDisclosed:a.company_disclosed===true,discussionDetails:a.discussion_details||'',opportunityDetails:a.opportunity_details||''}))});
  }));
  r.post('/admin/applications/:id/company-stage', osfOnly, adminAuth, requireRole('OSF_ADMIN', 'SUPER_ADMIN'), route(async (req, res) => {
    const input = stageInput(req.body);
    const view = await g.transaction(async opts => {
      const a = await C('applications').findOne({ _id: req.params.id }, opts);
      if (!a) throw new InputError('Application not found.', 404);
      if (!COMPANY_STAGE_STATUSES.includes(a.status)) throw new InputError('Company-stage settings apply only to shortlisted students forwarded to the company.', 409);
      const ts = new Date().toISOString(), actor = { role: 'admin', id: req.admin.id };
      const disclose = input.company_disclosed === true && a.company_disclosed !== true;
      const discuss = 'discussion_details' in input && input.discussion_details && input.discussion_details !== a.discussion_details;
      const updated = await C('applications').findOneAndUpdate({ _id: a._id, status: a.status, company_stage_revision: a.company_stage_revision ?? null },
        { $set: { ...input, updated_at: ts }, $inc: { company_stage_revision: 1 } }, { ...opts, returnDocument: 'after' });
      if (!updated) throw new InputError('This application changed while you were working. Reload and try again.', 409);
      const rev = updated.company_stage_revision, link = `/student/applications/${a._id}`;
      if (disclose) await g.notify('student', a.student_id, 'COMPANY_DISCLOSED', `${a._id}:${rev}`, 'OSF has shared the name of the company evaluating your work.', link, opts);
      if (discuss) await g.notify('student', a.student_id, 'COMPANY_DISCUSSION', `${a._id}:${rev}`, 'The company would like a discussion. Open your application for the details from OSF.', link, opts);
      await g.audit(actor, 'company_stage.update', a._id, { changed: Object.keys(input),
        previous_value: Object.fromEntries(Object.keys(input).map(key => [key, a[key] ?? null])), new_value: input }, opts);
      const c = await C('challenges').findOne({ _id: a.challenge_id }, { ...opts, projection: { company_id: 1 } });
      const company = c && await C('companies').findOne({ _id: c.company_id }, { ...opts, projection: { company_name: 1 } });
      return companyEvaluationView(updated, company?.company_name);
    });
    res.json({ companyEvaluation: view });
  }));
  return r;
}
