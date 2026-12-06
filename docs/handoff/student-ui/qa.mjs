// Student-only visual/interaction harness. All records are isolated throwaway fixtures.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from '@playwright/test';
import { createServer as createVite } from 'vite';
import { useThrowawayDb } from '../../../server/testSupport/mongo.js';
import { hashPassword } from '../../../server/security.js';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const arg = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1] || fallback;
const stage = arg('stage', 'before');
const widths = arg('widths', '1440').split(',').map(Number);
const out = resolve(root, 'docs/handoff/student-ui', stage === 'before' || stage.endsWith('-before') ? stage : '');
const selected = arg('pages', '').split(',').filter(Boolean);
const fixed = Date.parse('2026-12-06T08:00:00Z'), day = 86400000;
const at = n => new Date(fixed + n * day).toISOString();
const password = 'MomentumOnly!2026';
const studentEmail = 'mira@osf.example', companyEmail = 'hello@orbit.example', adminEmail = 'admin@osf.example';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://127.0.0.1:3210';
process.env.ADMIN_APP_ORIGIN = 'http://127.0.0.1:3211';
process.env.OTP_HMAC_SECRET = 'student-ui-isolated-fixture-only-secret-32';
const mongo = await useThrowawayDb();
if (!mongo) throw new Error('Isolated MongoDB is required for real API/browser verification.');
const backend = await import('../../../server/index.js');
const db = mongo.db, hash = await hashPassword(password);
await db.collection('companies').insertMany(['Orbit Works', 'Northstar Studio', 'Fieldwork Labs'].map((name, i) => ({ _id: `momentum-co${i}`, company_name: name, email: i ? `hello${i}@osf.example` : companyEmail, approval_status: 'APPROVED', status: 'VERIFIED', created_at: at(-60 - i), verified_at: at(-59), country: 'India', country_code: 'IN', state: 'Maharashtra', city: 'Pune', postal: '411001', address1: 'Company headquarters', contact_name: 'Asha Rao', industry: 'Information Technology', company_size: '11â€“50', description: 'A team building useful digital products.' })));
await db.collection('users').insertOne({ _id: 'momentum-user', company_id: 'momentum-co0', user_id: 'OSF-MOMENTUM', password_hash: hash, password_setup_status: 'COMPLETED', email_verified: 1 });
await db.collection('student_users').insertOne({ _id: 'momentum-account', email: studentEmail, password_hash: hash, email_verified: 1, account_status: 'ACTIVE', created_at: at(-60), password_created_at: at(-60) });
await db.collection('students').insertOne({ _id: 'momentum-student', account_id: 'momentum-account', full_name: 'Mira Shah', college: 'Western Institute of Technology', degree: 'B.Tech, Computer Science', graduation_year: 2027, location: 'Pune, India', about: 'I build thoughtful interfaces that make everyday work a little easier. My interests are accessible product design, clean front-end architecture and learning through practical projects with a clear purpose.', github_url: 'https://github.com/mira', portfolio_url: 'https://mira.example', profile_visible: 1, created_at: at(-60), updated_at: at(-1) });
await db.collection('student_skills').insertMany(['React', 'JavaScript', 'CSS', 'Accessibility', 'Node'].map((skill, i) => ({ _id: `momentum-skill${i}`, student_id: 'momentum-student', skill })));
await db.collection('student_projects').insertMany(['Community library', 'Personal finance planner'].map((title, i) => ({ _id: `momentum-project${i}`, student_id: 'momentum-student', title, description: 'An accessible interface with clear navigation and thoughtful interaction details.', project_url: `https://github.com/mira/project-${i}`, created_at: at(-12 - i), updated_at: at(-5) })));
await db.collection('admin_users').insertOne({ _id: 'momentum-admin', email: adminEmail, full_name: 'Aarav Rao', password_hash: hash, account_status: 'ACTIVE', created_at: at(-60) });
const titles = ['Build a thoughtful product workspace', 'Design a reusable component library', 'Make community information easier to find', 'Create an accessible booking experience', 'Bring a learning dashboard to life', 'Explore a better onboarding flow'];
await db.collection('challenges').insertMany(titles.map((title, i) => ({ _id: `momentum-ch${i}`, company_id: `momentum-co${i % 3}`, role_title: title, task_description: 'Turn a clear brief into an accessible, responsive interface. Share your reasoning, the working implementation and a concise guide to your decisions.', required_skills: i % 2 ? ['CSS', 'Accessibility'] : ['React', 'JavaScript'], status: i === 5 ? 'CLOSED' : 'PUBLISHED', challenge_type: 'HIRING', domain: 'Product engineering', expected_deliverables: 'Working interface, source code and a concise walkthrough.', allowed_submission_formats: ['LINK', 'PDF', 'TXT'], individual_task_duration_days: 7, candidate_count: 5, accepted_count: i < 3 ? 1 : 0, application_opens_at: at(-50), application_closes_at: at(4 + i), overall_deadline: at(30), is_paid: i % 2 === 0, compensation_details: i % 2 === 0 ? 'Compensation discussed with selected candidates.' : null, evaluation_criteria: [{ id: '1', name: 'Quality of work', maximumMarks: 10, weightage: 100 }], created_at: at(-20 + i), updated_at: at(-10 + i) })));
const applicationStates = ['IN_PROGRESS', 'ACCEPTED', 'SUBMITTED', 'PENDING', 'REJECTED'];
await db.collection('applications').insertMany(applicationStates.map((status, i) => ({ _id: `momentum-app${i}`, challenge_id: `momentum-ch${i === 4 ? 5 : i}`, student_id: 'momentum-student', status, applied_at: at(i === 4 ? -40 : -10 + i * 2), started_at: [0, 2].includes(i) ? at(-4) : null, individual_deadline: i === 0 ? at(0.75) : i === 2 ? at(-2) : null, accepted_at: i < 3 ? at(-5) : null, candidate_outcome: i === 2 ? 'SELECTED' : null, selected_at: i === 2 ? at(-1) : null, created_at: at(-10), updated_at: at(-1) })));
await db.collection('submissions').insertOne({ _id: 'momentum-submission', application_id: 'momentum-app2', github_url: 'https://github.com/mira/community', supporting_information: 'A concise walkthrough of the design decisions and accessibility checks.', submitted_at: at(-3), updated_at: at(-3) });
await db.collection('evaluations').insertOne({ _id: 'momentum-evaluation', application_id: 'momentum-app2', challenge_id: 'momentum-ch2', company_id: 'momentum-co2', publication_status: 'PUBLISHED', scores: [{ criterionId: '1', marks: 8.5 }], weighted_total: 85, feedback: 'Clear thinking and careful attention to accessibility.', evaluated_at: at(-1) });
await db.collection('assessments').insertMany([0, 1].map(i => ({ _id: `momentum-assessment${i}`, company_id: 'momentum-co0', title: i ? 'Accessible interface fundamentals' : 'Practical React reasoning', description: 'Explain your choices through a short set of practical questions.', related_skill: i ? 'Accessibility' : 'React', instructions: 'Read each question carefully and choose the most appropriate answer.', duration_minutes: 30, status: 'PUBLISHED', created_at: at(-15 + i) })));
await db.collection('assessment_questions').insertOne({ _id: 'momentum-question', assessment_id: 'momentum-assessment0', question_text: 'Which approach gives an interactive control a clear accessible name?', question_order: 0, options: [{ id: 'a', text: 'Use an explicit associated label.' }, { id: 'b', text: 'Use colour alone.' }], correct_option: 'a' });
await db.collection('assessment_attempts').insertOne({ _id: 'momentum-attempt', assessment_id: 'momentum-assessment0', student_id: 'momentum-student', status: 'SUBMITTED', review_status: 'REVIEWED', manual_score: 90, company_feedback: 'Thoughtful and well-explained answers.', started_at: at(-5), submitted_at: at(-5), reviewed_at: at(-4), answers: [{ questionId: 'momentum-question', optionId: 'a' }] });
await db.collection('private_data_requests').insertMany([['momentum-request0', 'momentum-co2', 'AWAITING_STUDENT'], ['momentum-request1', 'momentum-co1', 'APPROVED']].map(([id, company, status]) => ({ _id: id, company_id: company, student_id: 'momentum-student', fields: ['email', 'college'], reason: 'Contact information for a selected hiring opportunity.', status, pending: status !== 'APPROVED', history: [{ status: 'PENDING_ADMIN', actor_role: 'company', at: at(-3) }, { status, actor_role: 'admin', at: at(-2) }], created_at: at(-3) })));
await db.collection('private_data_grants').insertOne({ _id: 'momentum-grant', request_id: 'momentum-request1', company_id: 'momentum-co1', student_id: 'momentum-student', fields: ['email', 'college'], active: true, created_at: at(-2) });
await db.collection('notifications').insertMany([['APPLICATION_ACCEPTED', 'Your component-library application was accepted.', '/student/applications/momentum-app1', null, -0.1], ['EVALUATION_PUBLISHED', 'Your community project evaluation is available.', '/student/applications/momentum-app2', null, -1], ['CONSENT_REQUESTED', 'A company is asking for your consent to share selected information.', '/student/privacy/requests/momentum-request0', at(-2), -2]].map(([event, message, destination, read, n], i) => ({ _id: `momentum-notice${i}`, role: 'student', account_id: 'momentum-student', event, message, destination, read_at: read, created_at: at(n) })));

const api = createServer(backend.app);
await new Promise(r => api.listen(0, '127.0.0.1', r));
const createWeb = async (port, mode) => {
  const server = await createVite({ root: resolve(root, 'client'), configFile: resolve(root, 'client/vite.config.js'), mode, server: { host: '127.0.0.1', port, strictPort: true, proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}`, changeOrigin: false } } } });
  await server.listen(); return server;
};
const web = await createWeb(3210, 'test'), adminWeb = await createWeb(3211, 'admin');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const problems = [], snapshots = [], contexts = [];
const pages = { overview: '/student/dashboard', profile: '/student/profile', challenges: '/student/challenges', applications: '/student/applications', privacy: '/student/privacy', skills: '/student/skills', notifications: '/student/notifications', settings: '/student/settings' };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function context(role = 'student') {
  const c = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, reducedMotion: 'reduce', baseURL: role === 'admin' ? 'http://127.0.0.1:3211' : 'http://127.0.0.1:3210' }); contexts.push(c);
  await c.addInitScript(time => { const OriginalDate = Date; globalThis.Date = class extends OriginalDate { constructor(...args) { super(...(args.length ? args : [time])); } static now() { return time; } }; }, fixed);
  const p = await c.newPage();
  const path = role === 'admin' ? '/admin/login' : role === 'company' ? '/login' : '/student/login';
  await p.goto(path); await p.waitForLoadState('networkidle');
  if (role === 'admin') await p.getByLabel('Admin email', { exact: true }).fill(adminEmail);
  else if (role === 'company') await p.getByLabel('OSF User ID', { exact: true }).fill('OSF-MOMENTUM');
  else await p.getByLabel('Email address', { exact: true }).fill(studentEmail);
  await p.getByLabel('Password', { exact: true }).fill(password);
  await p.getByRole('button', { name: 'Sign in', exact: true }).click();
  await p.waitForURL(role === 'admin' ? '**/admin' : role === 'company' ? '**/dashboard' : '**/student/dashboard');
  await p.waitForLoadState('networkidle');
  return { c, p };
}
async function shot(page, name, path, width, directory = String(width)) {
  await page.setViewportSize({ width, height: width <= 500 ? 1000 : 1000 });
  await page.goto(path); await page.waitForLoadState('networkidle'); await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (overflow > 1) problems.push(`${name}@${width}: horizontal overflow ${overflow}`);
  await mkdir(resolve(out, directory), { recursive: true });
  const file = resolve(out, directory, `${name}.png`), bytes = await page.screenshot({ path: file, fullPage: true, animations: 'disabled' });
  snapshots.push({ name, width, path: file.replace(root + '\\', ''), sha256: sha(bytes) });
  console.log(`SCREEN ${stage} ${name} ${width} overflow=${overflow}`);
  return bytes;
}
try {
  const { p, c } = await context();
  p.on('pageerror', e => problems.push(`JS ${e.message}`));
  p.on('console', m => { if (m.type() === 'error') problems.push(`CONSOLE ${m.text()}`); });
  p.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });
  for (const width of widths) for (const [name, path] of Object.entries(pages)) if (!selected.length || selected.includes(name)) await shot(p, name, path, width);
  if (arg('isolation', 'run') !== 'skip') {
  const company = await context('company'), admin = await context('admin');
  const publicContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' }); contexts.push(publicContext);
  const publicPage = await publicContext.newPage();
  for (const [page, name, path] of [[publicPage, 'public', 'http://127.0.0.1:3210/terms'], [company.p, 'company', '/dashboard'], [admin.p, 'admin', '/admin']]) {
    const bytes = await shot(page, name, path, 1440, 'isolation');
    if (stage !== 'before') {
      const prior = await readFile(resolve(root, 'docs/handoff/student-ui/before/isolation', `${name}.png`));
      if (sha(prior) !== sha(bytes)) problems.push(`ISOLATION ${name} differs from baseline`);
      else console.log(`PASS pixel-identical ${name}`);
    }
  }
  }
  if (stage !== 'before' && !stage.endsWith('-before')) {
    const check = await import('./checks.mjs').catch(e => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return null; });
    if (check) await check.default({ page: p, context: c, browser, db, base: 'http://127.0.0.1:3210', problems, fixed, root, stage, pages: Object.entries(pages).filter(([name]) => !selected.length || selected.includes(name)) });
  }
} catch (error) {
  problems.push(`HARNESS ${error.stack || error.message}`);
} finally {
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, `${stage}-results.json`), JSON.stringify({ stage, widths, snapshots, problems }, null, 2) + '\n');
  console.log(JSON.stringify({ stage, screenshots: snapshots.length, problems }));
  for (const c of contexts) await c.close();
  await browser.close(); await web.close(); await adminWeb.close(); api.closeAllConnections(); await new Promise(r => api.close(r)); await backend.closeDatabase(); await mongo.drop();
}
if (stage !== 'before' && problems.length) process.exitCode = 1;
