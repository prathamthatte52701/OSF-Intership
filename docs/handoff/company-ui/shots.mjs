// Company UI check on a throwaway database (dev data untouched).
// Usage: node --env-file=<repo .env> docs/handoff/company-ui/shots.mjs <outDir> [--widths=1760,1440,1024,768,390]
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createServer as createVite } from 'vite';
import { useThrowawayDb } from '../../../server/testSupport/mongo.js';
import { hashPassword } from '../../../server/security.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const out = resolve(repo, process.argv[2] || 'artifacts/ui/company');
const widths = (process.argv.find((a) => a.startsWith('--widths='))?.slice(9) || '1440')
  .split(',')
  .map(Number);
const password = 'BrowserOnly!2026';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://127.0.0.1:3010';
process.env.ADMIN_APP_ORIGIN = 'http://127.0.0.1:3011';
process.env.OTP_HMAC_SECRET = 'browser-test-only-pepper-more-than-32-characters';

const mongo = await useThrowawayDb();
if (!mongo) throw new Error('MongoDB is required.');
const backend = await import('../../../server/index.js');
const api = createServer(backend.app);
await new Promise((r) => api.listen(0, '127.0.0.1', r));
const web = await createVite({
  root: resolve(repo, 'client'),
  configFile: resolve(repo, 'client/vite.config.js'),
  server: {
    port: 3010,
    strictPort: true,
    host: '127.0.0.1',
    proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}`, changeOrigin: false } },
  },
  mode: 'test',
});
await web.listen();

const db = mongo.db,
  day = 86400000,
  at = (n) => new Date(Date.now() + n * day).toISOString();
const hash = await hashPassword(password);
for (const [id, userId, status] of [
  ['coA', 'OSF-APPROVED', 'APPROVED'],
  ['coP', 'OSF-PENDING', 'PENDING_APPROVAL'],
]) {
  await db.collection('companies').insertOne({
    _id: id,
    company_name: id === 'coA' ? 'Sahyadri Software Works' : 'Narmada Fintech',
    email: `${id}@example.test`,
    approval_status: status,
    status: 'PENDING',
    verified_at: at(-5),
    created_at: at(-9),
    contact_name: 'Asha Rao',
    city: 'Pune',
    country: 'India',
    duplicate_name_key: id,
  });
  await db
    .collection('users')
    .insertOne({
      _id: `u${id}`,
      user_id: userId,
      company_id: id,
      password_hash: hash,
      email_verified: 1,
      password_setup_status: 'COMPLETED',
      must_change_password: 0,
      created_at: at(-9),
    });
}
const base = {
  company_id: 'coA',
  domain: 'Web development',
  challenge_type: 'HIRING',
  task_description: 'Build an accessible dashboard for our team.',
  expected_deliverables: 'Repository and short note.',
  required_skills: ['React'],
  candidate_count: 20,
  application_opens_at: at(-3),
  individual_task_duration_days: 7,
  evaluation_criteria: [],
  allowed_submission_formats: ['LINK'],
  difficulty: 'BEGINNER',
  opportunity_type: 'PROJECT',
  created_at: at(-2),
};
const states = ['PUBLISHED', 'DRAFT', 'PAUSED', 'CLOSED', 'ARCHIVED', 'SUSPENDED', 'PUBLISHED'];
await db.collection('challenges').insertMany(
  states.map((s, i) => ({
    ...base,
    _id: `ch${i}`,
    role_title:
      i === 6
        ? `Closed by an administrator ${'with a very long title '.repeat(3)}`
        : `Frontend build ${i + 1}`,
    status: s,
    application_closes_at: at(i === 0 ? 0.4 : 2),
    overall_deadline: at(i === 0 ? 0.5 : 10 + i),
    ...(i === 6
      ? {
          status: 'CLOSED',
          closed_by: 'ADMIN',
          closed_reason: 'Policy review: the brief asked for unpaid full-time work.',
          closed_at: at(-1),
        }
      : {}),
    ...(s === 'SUSPENDED' ? { suspended_from: 'PUBLISHED' } : {}),
  })),
);
await db
  .collection('applications')
  .insertMany(
    Array.from({ length: 4 }, (_, i) => ({
      _id: `ap${i}`,
      challenge_id: 'ch0',
      student_id: `st${i}`,
      status: 'PENDING',
      applied_at: at(-1),
    })),
  );

const browser = await chromium.launch({ channel: 'msedge' });
const problems = [];
const log = (m) => console.log(m);
const watch = (page) => {
  page.on('pageerror', (e) => problems.push(`${page.url()} ${e.message}`));
  page.on(
    'console',
    (m) => m.type() === 'error' && problems.push(`${page.url()} console: ${m.text()}`),
  );
  page.on(
    'response',
    (r) => r.status() >= 400 && problems.push(`${r.status()} ${new URL(r.url()).pathname}`),
  );
};
async function signIn(context, userId) {
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:3010/login');
  await page.getByLabel('OSF User ID', { exact: true }).fill(userId);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/dashboard**');
  watch(page);
  return page;
}
const routes = {
  challenges: '/dashboard/challenges',
  'challenge-new': '/dashboard/challenges/new',
  applicants: '/dashboard/challenges/ch0/applicants',
  overview: '/dashboard',
  privacy: '/dashboard/privacy',
  talent: '/dashboard/talent',
  skills: '/dashboard/skills',
  profile: '/dashboard/company',
  settings: '/dashboard/settings',
  notifications: '/dashboard/notifications',
};
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await signIn(context, 'OSF-APPROVED');
  await page.waitForLoadState('networkidle');
  problems.length = 0;
  for (const width of widths) {
    await mkdir(resolve(out, String(width)), { recursive: true });
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    for (const [name, path] of Object.entries(routes)) {
      await page.goto(`http://127.0.0.1:3010${path}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(700);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (overflow > 1) problems.push(`${width} ${name}: horizontal overflow ${overflow}px`);
      await page.screenshot({ path: resolve(out, String(width), `${name}.png`), fullPage: true });
    }
  }
  const checks = await import('./checks.mjs').catch(() => null);
  if (checks) await checks.default({ page, db, problems, log });
  const pending = await signIn(
    await browser.newContext({ viewport: { width: 1440, height: 900 } }),
    'OSF-PENDING',
  );
  for (const width of widths) {
    await pending.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    await pending.goto('http://127.0.0.1:3010/dashboard');
    await pending.waitForLoadState('networkidle');
    await pending.waitForTimeout(500);
    await pending.screenshot({
      path: resolve(out, String(width), 'approval-gate.png'),
      fullPage: true,
    });
  }
  await pending.goto('http://127.0.0.1:3010/dashboard/challenges');
  await pending.waitForLoadState('networkidle');
  await pending.screenshot({ path: resolve(out, 'pending-challenges-guard.png') });
} finally {
  console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join('\n')}` : 'NO PROBLEMS');
  await browser.close();
  await web.close();
  api.closeAllConnections();
  await new Promise((r) => api.close(r));
  await backend.closeDatabase();
  await mongo.drop();
}
process.exit(0);
