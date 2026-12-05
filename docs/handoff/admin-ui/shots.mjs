// Admin UI check on a throwaway database (dev data untouched).
// Usage: node docs/handoff/admin-ui/shots.mjs <outDir> [--widths=1440,1024,768,390]
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createServer as createVite } from 'vite';
import { useThrowawayDb } from '../../../server/testSupport/mongo.js';
import { bootstrapAdmin } from '../../../server/scripts/bootstrap-admin.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const out = resolve(repo, process.argv[2] || 'artifacts/ui/admin');
const widths = (process.argv.find((a) => a.startsWith('--widths='))?.slice(9) || '1440')
  .split(',')
  .map(Number);
const password = 'BrowserOnly!2026',
  email = 'browser-admin@example.test';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://127.0.0.1:3010';
process.env.ADMIN_APP_ORIGIN = 'http://127.0.0.1:3011';
process.env.OTP_HMAC_SECRET = 'browser-test-only-pepper-more-than-32-characters';

const mongo = await useThrowawayDb();
if (!mongo) throw new Error('MongoDB is required.');
const backend = await import('../../../server/index.js');
await bootstrapAdmin(mongo, { email, password });
const api = createServer(backend.app);
await new Promise((r) => api.listen(0, '127.0.0.1', r));
const vite = async (port, mode) => {
  const v = await createVite({
    root: resolve(repo, 'client'),
    configFile: resolve(repo, 'client/vite.config.js'),
    server: {
      port,
      strictPort: true,
      host: '127.0.0.1',
      proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}`, changeOrigin: false } },
    },
    mode,
  });
  await v.listen();
  return v;
};
const web = await vite(3010, 'test'),
  admin = await vite(3011, 'admin');

const db = mongo.db,
  day = 86400000,
  at = (n) => new Date(Date.now() - n * day).toISOString(),
  me = await db.collection('admin_users').findOne({ email });
const statuses = [
  'PENDING_APPROVAL',
  'UNDER_REVIEW',
  'MORE_INFORMATION_REQUIRED',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
];
const names = [
  'Sahyadri Software Works',
  'Indus Analytics',
  'Konkan Design Studio',
  'Deccan Cloud Labs',
  'Narmada Fintech',
  'The Extraordinarily Long Named Western Ghats Applied Robotics And Automation Collective Private Limited',
];
await db.collection('companies').insertMany(
  statuses.map((s, i) => ({
    _id: `co${i}`,
    company_name: names[i],
    email: `hello${i}@example.test`,
    approval_status: s,
    duplicate_name_key: `co${i}`,
    industry: 'Information Technology',
    company_size: '11–50',
    contact_name: 'Asha Rao',
    designation: 'Founder',
    city: 'Pune',
    country: 'India',
    verified_at: i % 2 ? at(i) : null,
    created_at: at(i * 2),
  })),
);
await db.collection('student_users').insertMany(
  ['ACTIVE', 'ACTIVE', 'SUSPENDED'].map((s, i) => ({
    _id: `st${i}`,
    email: `student${i}@example.test`,
    account_status: s,
    created_at: at(i * 3),
  })),
);
await db.collection('challenges').insertMany(
  ['PUBLISHED', 'DRAFT', 'PAUSED', 'CLOSED', 'SUSPENDED', 'ARCHIVED'].map((s, i) => ({
    _id: `ch${i}`,
    company_id: i === 5 ? 'missing' : 'co3',
    role_title: `Frontend build ${i + 1}`,
    domain: 'Web development',
    status: s,
    task_description: 'Build an accessible dashboard.',
    expected_deliverables: 'Repository and short note.',
    overall_deadline: new Date(Date.now() + (i === 0 ? 0.5 : i + 3) * day).toISOString(),
    application_closes_at: new Date(Date.now() + 2 * day).toISOString(),
    suspended_from: 'PUBLISHED',
    created_at: at(i),
  })),
);
await db.collection('private_data_requests').insertMany(
  ['PENDING_ADMIN', 'CONSENTED', 'APPROVED', 'DENIED'].map((s, i) => ({
    _id: `pr${i}`,
    company_id: 'co3',
    company_name: names[3],
    student_id: `student-${i + 1}`,
    fields: ['email', 'phone'],
    reason: 'Needed to arrange the final interview.',
    status: s,
    pending: i < 2,
    history: [{ status: s, actor_role: 'company', at: at(i) }],
    created_at: at(i),
  })),
);
const events = [
  ['company.approval', { previous_status: 'APPROVED', new_status: 'SUSPENDED' }],
  ['company.approval', { previous_status: 'UNDER_REVIEW', new_status: 'REJECTED' }],
  ['company.approval', { previous_status: 'UNDER_REVIEW', new_status: 'APPROVED' }],
  ['company.registration.update', { major: true }],
  ['privacy.withdraw', {}],
  ['privacy.request', {}],
  ['student.status', { status: 'SUSPENDED', reason: 'Repeated policy breach.' }],
];
await db.collection('audit_logs').insertMany(
  events.map(([action, extra], i) => ({
    _id: `au${i}`,
    actor_id: i < 3 || i === 6 ? me._id : 'co3',
    actor_role: i < 3 || i === 6 ? 'admin' : 'company',
    action,
    resource_id: 'co3',
    ...extra,
    created_at: at(i / 2),
  })),
);
await db.collection('notifications').insertMany(
  [0, 1, 4].map((n, i) => ({
    _id: `no${i}`,
    role: 'admin',
    account_id: me._id,
    event: 'COMPANY_VERIFIED',
    message: 'A verified company application needs review.',
    destination: '/admin/companies/co0',
    read_at: i === 2 ? at(0) : null,
    dedupe_key: `no${i}`,
    resource_id: `no${i}`,
    created_at: at(n),
  })),
);

const pages = {
  overview: '/admin',
  companies: '/admin/companies',
  review: '/admin/companies/co1',
  students: '/admin/students',
  challenges: '/admin/challenges',
  privacy: '/admin/privacy',
  audit: '/admin/audit',
  notifications: '/admin/notifications',
  settings: '/admin/settings',
};
const browser = await chromium.launch({ channel: 'msedge' });
const problems = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${page.url()} ${e.message}`));
  page.on(
    'console',
    (m) => m.type() === 'error' && problems.push(`${page.url()} console: ${m.text()}`),
  );
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  await page.goto('http://127.0.0.1:3011/admin/login');
  await page.getByLabel('Admin email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'A clear view of OSF.' }).waitFor();
  problems.length = 0; // the signed-out session probe is an expected 401
  for (const width of widths) {
    await mkdir(resolve(out, String(width)), { recursive: true });
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    for (const [name, path] of Object.entries(pages)) {
      await page.goto(`http://127.0.0.1:3011${path}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(900);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      if (overflow > 1) problems.push(`${width} ${name}: horizontal overflow ${overflow}px`);
      await page.screenshot({ path: resolve(out, String(width), `${name}.png`), fullPage: true });
    }
  }
  const checks = await import('./checks.mjs').catch(() => null);
  if (checks) await checks.default({ page, db, problems });
  // isolation: pages outside the admin portal
  await page.setViewportSize({ width: 1440, height: 900 });
  const other = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await mkdir(resolve(out, 'other'), { recursive: true });
  for (const [name, path] of [
    ['company-login', '/login'],
    ['student-login', '/student/login'],
    ['register', '/register'],
  ]) {
    await other.goto(`http://127.0.0.1:3010${path}`);
    await other.waitForLoadState('networkidle');
    await other.waitForTimeout(900);
    await other.screenshot({ path: resolve(out, 'other', `${name}.png`) });
  }
} finally {
  console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'NO PROBLEMS');
  await browser.close();
  await web.close();
  await admin.close();
  api.closeAllConnections();
  await new Promise((r) => api.close(r));
  await backend.closeDatabase();
  await mongo.drop();
}
process.exit(0);
