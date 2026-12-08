import { InputError } from './validation.js';
import { field } from './registration.js';
export const DAY = 86400000;
export const activeChallengeFilter = (now = Date.now()) => ({status:'PUBLISHED',overall_deadline:{$gt:new Date(now).toISOString()}});
export const isActiveChallenge = (challenge, now = Date.now()) => challenge.status==='PUBLISHED' && Number.isFinite(Date.parse(challenge.overall_deadline)) && Date.parse(challenge.overall_deadline)>now;
export const isExpiredChallenge = (challenge, now = Date.now()) => Number.isFinite(Date.parse(challenge.overall_deadline)) && Date.parse(challenge.overall_deadline)<=now;
export const CHALLENGE_TRANSITIONS = Object.freeze({ DRAFT: ['PUBLISHED','ARCHIVED'], PUBLISHED: ['PAUSED','CLOSED','ARCHIVED'], PAUSED: ['PUBLISHED','CLOSED','ARCHIVED'], CLOSED: ['ARCHIVED'], SUSPENDED: [], ARCHIVED: [] });
export function criteria(input) {
  if (!Array.isArray(input) || !input.length || input.length > 30 || input.some(c => !c || typeof c !== 'object' || Array.isArray(c))) throw new InputError('Provide 1–30 valid evaluation criteria.');
  const list = input.map((c,i) => ({ id: String(i + 1), name: field(c.name, 'Criterion name', 1,100), description: c.description ? field(c.description, 'Criterion description',1,1000) : '', maximumMarks: c.maximumMarks, weightage: c.weightage }));
  if (list.some(c => typeof c.maximumMarks !== 'number' || !Number.isFinite(c.maximumMarks) || c.maximumMarks <= 0 || c.maximumMarks > 10000 || typeof c.weightage !== 'number' || !Number.isFinite(c.weightage) || c.weightage <= 0 || c.weightage > 100) || Math.abs(list.reduce((s,c) => s+c.weightage,0)-100) > 0.000001) throw new InputError('Criterion marks must be positive and total weightage must equal 100%.');
  return list;
}
export function weightedScore(rubric, scores, publish) {
  if (!Array.isArray(scores) || scores.length > rubric.length) throw new InputError('Invalid criterion scores.');
  const ids = new Set(); let total = 0;
  for (const score of scores) {
    const c = rubric.find(c => c.id === score.criterionId);
    if (!c || ids.has(c.id) || typeof score.marks !== 'number' || !Number.isFinite(score.marks) || score.marks < 0 || score.marks > c.maximumMarks) throw new InputError('Invalid or duplicate criterion score.');
    ids.add(c.id); total += score.marks / c.maximumMarks * c.weightage;
  }
  if (publish && ids.size !== rubric.length) throw new InputError('Score every criterion before publishing.');
  return Math.round(total * 10000) / 10000;
}
export function ranks(evaluations) {
  const sorted = [...evaluations].sort((a,b) => b.weighted_total-a.weighted_total || a.application_id.localeCompare(b.application_id));
  let rank = 0, previous;
  return sorted.map((e,i) => { if (e.weighted_total !== previous) rank = i+1; previous=e.weighted_total; return { ...e, rank }; });
}
// Computes the granted deadline when a task first starts.
export function startDeadline(now, durationDays, overall) {
  const final = Date.parse(overall);
  if (!Number.isFinite(now) || !Number.isInteger(durationDays) || durationDays < 1 || !Number.isFinite(final) || now >= final) throw new InputError('The final deadline has passed or is invalid.', 409);
  return new Date(Math.min(now + durationDays * DAY, final)).toISOString();
}
// Returns an existing task's effective deadline, preserving compensation and the overall cap.
export function effectiveDeadline(application, challenge) {
  const individual = Date.parse(application.individual_deadline);
  const overall = challenge?.overall_deadline == null ? Infinity : Date.parse(challenge.overall_deadline);
  const deadline = Math.min(individual, overall);
  return Number.isFinite(deadline) ? new Date(deadline).toISOString() : null;
}
export function challengeInput(body, current = null) {
  const pick = (a,b, fallback) => body[a] ?? current?.[b] ?? fallback;
  const roleTitle = field(pick('roleTitle','role_title', body.title), 'Challenge title',2,150);
  const description = field(pick('taskDescription','task_description', body.problemStatement), 'Problem statement',20,12000);
  const skills = pick('requiredSkills','required_skills',[]);
  if (!Array.isArray(skills) || !skills.length || skills.length>40 || skills.some(x => typeof x !== 'string' || !x.trim() || x.length>60)) throw new InputError('Provide 1–40 valid skills.');
  const category = pick('challengeType','challenge_type','HIRING'); if (!['HIRING','SKILL_DEVELOPMENT'].includes(category)) throw new InputError('Invalid challenge type.');
  const difficulty = pick('difficulty','difficulty','BEGINNER'); if (!['BEGINNER','INTERMEDIATE','ADVANCED'].includes(difficulty)) throw new InputError('Invalid difficulty.');
  const formats = pick('allowedSubmissionFormats','allowed_submission_formats',['LINK','PDF','TXT','ZIP','PNG','JPG']);
  if (!Array.isArray(formats) || !formats.length || formats.some(x => !['LINK','PDF','TXT','ZIP','PNG','JPG'].includes(x))) throw new InputError('Invalid submission formats.');
  const opens = pick('applicationOpensAt','application_opens_at'); const closes = pick('applicationClosesAt','application_closes_at'); const final = pick('overallDeadline','overall_deadline');
  const duration = pick('individualTaskDurationDays','individual_task_duration_days'); const capacity = pick('candidateCount','candidate_count');
  if (![opens,closes,final].every(x => typeof x==='string' && Number.isFinite(Date.parse(x))) || Date.parse(opens)>Date.parse(closes) || Date.parse(closes)>Date.parse(final)) throw new InputError('Opening, closing and final deadlines must be coherent.');
  if (!Number.isInteger(duration) || duration<1 || duration>365 || !Number.isInteger(capacity) || capacity<1 || capacity>100000) throw new InputError('Specify valid duration (1–365 days) and capacity (1–100000).');
  if (Date.parse(opens) + duration*DAY > Date.parse(final)) throw new InputError('Final deadline must allow at least one complete task duration.');
  const team = pick('allowsTeam','allows_team',false); if (typeof team !== 'boolean') throw new InputError('Choose whether team participation is allowed.',400,{fields:{allowsTeam:'Choose yes or no.'}});
  const shortlist = pick('shortlistSize','shortlist_size',10); if (!Number.isInteger(shortlist) || shortlist < 1 || shortlist > 1000) throw new InputError('Shortlist size must be a whole number from 1 to 1000.',400,{fields:{shortlistSize:'Use a whole number from 1 to 1000.'}});
  const paid = pick('isPaid','is_paid',false); if (![true,false,0,1].includes(paid)) throw new InputError('Invalid paid status.');
  const optional = (a,b,max) => { const v=pick(a,b,null); return v == null || v === '' ? null : field(v,a,1,max); };
  return { role_title: roleTitle, task_description: description, required_skills: [...new Set(skills.map(s=>s.trim()))], challenge_type: category,
    domain: field(pick('domain','domain','General'), 'Domain',2,100), expected_deliverables: field(pick('expectedDeliverables','expected_deliverables'), 'Expected deliverables',2,5000), objective: optional('objective','objective',5000), allows_team: team, shortlist_size: shortlist,
    difficulty, opportunity_type: field(pick('opportunityType','opportunity_type','PROJECT'),'Opportunity type',2,100), allowed_submission_formats: formats,
    is_paid: paid ? 1 : 0, compensation_details: optional('compensationDetails','compensation_details',500), reference: optional('reference','reference',300), language: optional('language','language',100), extra_information: optional('extraInformation','extra_information',5000),
    candidate_count: capacity, application_opens_at: new Date(opens).toISOString(), application_closes_at: new Date(closes).toISOString(), overall_deadline: new Date(final).toISOString(), individual_task_duration_days: duration,
    evaluation_criteria: criteria(pick('evaluationCriteria','evaluation_criteria',[])),
  };
}
