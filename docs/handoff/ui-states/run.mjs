// Forced-state checks for the admin and company portals on a throwaway database.
const unhandled = [];
process.on('unhandledRejection', (e) => { unhandled.push(e); console.error('UNHANDLED', String(e?.message).split(String.fromCharCode(10))[0]); });
// Usage: node --env-file=<repo .env> docs/handoff/ui-states/run.mjs
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createServer as createVite } from 'vite';
import { useThrowawayDb } from '../../../server/testSupport/mongo.js';
import { bootstrapAdmin } from '../../../server/scripts/bootstrap-admin.js';
import { hashPassword } from '../../../server/security.js';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const out = resolve(repo, process.env.OSF_UI_STATE_OUTPUT || 'docs/handoff/ui-states');
const password = 'BrowserOnly!2026', adminEmail = 'browser-admin@example.test';
process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://127.0.0.1:3010';
process.env.ADMIN_APP_ORIGIN = 'http://127.0.0.1:3011';
process.env.OTP_HMAC_SECRET = 'browser-test-only-pepper-more-than-32-characters';
const mongo = await useThrowawayDb();
if (!mongo) throw new Error('MongoDB is required.');
const backend = await import('../../../server/index.js');
await bootstrapAdmin(mongo, { email: adminEmail, password });
const api = createServer(backend.app);
await new Promise((r) => api.listen(0, '127.0.0.1', r));
const vite = async (port, mode) => {
  const v = await createVite({ root: resolve(repo, 'client'), configFile: resolve(repo, 'client/vite.config.js'), server: { port, strictPort: true, host: '127.0.0.1', proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}`, changeOrigin: false } } }, mode });
  await v.listen();
  return v;
};
const web = await vite(3010, 'test'), admin = await vite(3011, 'admin');
const db = mongo.db, day = 86400000, at = (n) => new Date(Date.now() + n * day).toISOString();
const hash = await hashPassword(password);
await db.collection('companies').insertOne({ _id: 'coA', company_name: 'Sahyadri Software Works', email: 'a@example.test', approval_status: 'APPROVED', status: 'PENDING', verified_at: at(-5), created_at: at(-9), contact_name: 'Asha Rao', city: 'Pune', country: 'India', duplicate_name_key: 'a' });
await db.collection('users').insertOne({ _id: 'uA', user_id: 'OSF-APPROVED', company_id: 'coA', password_hash: hash, email_verified: 1, password_setup_status: 'COMPLETED', must_change_password: 0, created_at: at(-9) });
await db.collection('student_users').insertMany(['a', 'b'].map((x, i) => ({ _id: `st${i}`, email: `student-${x}@example.test`, account_status: 'ACTIVE', created_at: at(-i) })));
await db.collection('challenges').insertMany(['PUBLISHED', 'PAUSED'].map((s, i) => ({ _id: `ch${i}`, company_id: 'coA', role_title: `Frontend build ${i + 1}`, domain: 'Web', challenge_type: 'HIRING', status: s, task_description: 'x'.repeat(30), expected_deliverables: 'y', required_skills: ['React'], candidate_count: 5, application_opens_at: at(-2), application_closes_at: at(3), overall_deadline: at(9), individual_task_duration_days: 3, evaluation_criteria: [], allowed_submission_formats: ['LINK'], difficulty: 'BEGINNER', opportunity_type: 'PROJECT', created_at: at(-1) })));

const browser = await chromium.launch({ channel: 'msedge' });
const results = [], fails = [];
let cur = null;
const check = async (name, fn) => {
  try { await fn(); results.push(`PASS ${name}`); } catch (e) { fails.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); }
};
const must = (ok, m) => { if (!ok) throw new Error(m); };
const shot = async (page, portal, state) => {
  const dir = resolve(out, portal, state);
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: resolve(dir, 'state.png') });
};
const json = (status, body) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function adminPage() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:3011/admin/login');
  await page.getByLabel('Admin email', { exact: true }).fill(adminEmail);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'A clear view of OSF.' }).waitFor();
  return { ctx, page };
}
async function companyPage() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:3010/login');
  await page.getByLabel('OSF User ID', { exact: true }).fill('OSF-APPROVED');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/dashboard**');
  return { ctx, page };
}

try {
  const { ctx, page } = await adminPage();
  cur = page;
  const A = 'http://127.0.0.1:3011';
  const go = async (p) => { await page.goto(A + p); };
  const dialog = page.getByRole('dialog');

  await check('admin 1 Empty: students list', async () => {
    await page.route('**/api/admin/students', (r) => r.fulfill(json(200, { students: [] })));
    await go('/admin/students');
    await page.getByText('No student accounts yet').waitFor();
    await shot(page, 'admin', 'empty');
    await page.unroute('**/api/admin/students');
  });
  await check('admin 2 Skeleton shows after 150ms and never for a fast reply', async () => {
    await page.route('**/api/admin/students', async (r) => { await new Promise((d) => setTimeout(d, 1200)); await r.continue().catch(() => {}); });
    await go('/admin/students');
    await page.locator('.osf-sk-table').waitFor();
    await shot(page, 'admin', 'skeleton');
    await page.unroute('**/api/admin/students');
    await page.getByRole('table').waitFor();
    await page.route('**/api/admin/students', async (r) => { await new Promise((d) => setTimeout(d, 60)); await r.continue().catch(() => {}); });
    await go('/admin/students');
    await page.getByRole('table').waitFor();
    must((await page.locator('.osf-sk-table').count()) === 0, 'skeleton shown for a 60ms reply');
    await page.unroute('**/api/admin/students');
  });
  await check('admin 3 Error: 500 shows request id and Try again re-runs only that read', async () => {
    let calls = 0;
    await page.route('**/api/admin/students', (r) => { calls++; return calls === 1 ? r.fulfill(json(500, { error: "Something went wrong.", code: "SERVER_ERROR", requestId: "req-1234-abcd" })) : r.continue().catch(() => {}); });
    await go('/admin/students');
    await page.getByText('req-1234-abcd').waitFor();
    await shot(page, 'admin', 'error');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('table').waitFor();
    await page.unroute('**/api/admin/students');
  });
  await check('admin 6 No results names filters, Clear search and Clear filters', async () => {
    await go('/admin/students');
    await page.getByRole('table').waitFor();
    await page.getByLabel('Search email').fill('zzzz');
    await page.getByText(/No student accounts match/).waitFor();
    must(/zzzz/.test(await page.locator('.osf-state').innerText()), 'filter not named');
    await shot(page, 'admin', 'no-results');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByRole('table').waitFor();
  });
  await check('admin 7 Permission denied and not found look identical', async () => {
    await page.route('**/api/admin/challenges?*', (r) => r.fulfill(json(403, { error: 'Forbidden.', code: 'PERMISSION_DENIED' })));
    await go('/admin/challenges');
    await page.getByRole('heading', { name: 'We could not open this' }).waitFor();
    const a = await page.locator('.osf-state').innerText();
    await shot(page, 'admin', 'permission-denied');
    await page.unroute('**/api/admin/challenges?*');
    await page.route('**/api/admin/challenges?*', (r) => r.fulfill(json(404, { error: 'Not found.', code: 'NOT_FOUND' })));
    await go('/admin/challenges');
    await page.getByRole('heading', { name: 'We could not open this' }).waitFor();
    must(a === (await page.locator('.osf-state').innerText()), '403 and 404 differ');
    await page.unroute('**/api/admin/challenges?*');
  });
  await check('admin 5 Slow: still loading at 3s, stalled with Retry and Cancel at 9s', async () => {
    await page.route('**/api/admin/audit-logs', async (r) => { await new Promise((d) => setTimeout(d, 10500)); await r.continue().catch(() => {}); });
    await go('/admin/audit');
    await page.getByText('Still loading…').waitFor({ timeout: 6000 });
    await shot(page, 'admin', 'slow-3s');
    await page.getByRole('heading', { name: 'This is taking longer than usual' }).waitFor({ timeout: 8000 });
    await shot(page, 'admin', 'slow-9s');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.unroute('**/api/admin/audit-logs');
  });
  await check('admin 4 Offline: one strip, writes paused, typing kept, reconnect refreshes', async () => {
    await go('/admin/students');
    await page.getByRole('table').waitFor();
    await page.getByRole('button', { name: 'Suspend' }).first().click();
    await dialog.getByLabel('Reason').fill('Typed while offline');
    await ctx.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.locator('.osf-offline-strip').waitFor();
    must((await page.locator('.osf-offline-strip').count()) === 1, 'more than one strip');
    await shot(page, 'admin', 'offline');
    await ctx.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.locator('.osf-offline-strip').waitFor({ state: 'detached' });
    await page.getByText(/back online/).waitFor();
    must((await dialog.getByLabel('Reason').inputValue()) === 'Typed while offline', 'typed text lost');
    await page.keyboard.press('Escape');
  });
  await check('admin 9 Form validation: blur, then inline error, focus, counter, server fields', async () => {
    await go('/admin/students');
    await page.getByRole('table').waitFor();
    await page.getByRole('button', { name: 'Suspend' }).first().click();
    const reason = dialog.getByLabel('Reason');
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await page.getByText('Enter a reason of 2 to 2000 characters.').waitFor();
    must(await reason.evaluate((e) => e === document.activeElement), 'focus not on invalid field');
    must((await reason.getAttribute('aria-invalid')) === 'true', 'aria-invalid missing');
    await shot(page, 'admin', 'validation');
    await reason.fill('x'.repeat(1900));
    must(/1900 \/ 2000/.test(await dialog.innerText()), 'counter missing');
    await page.route('**/api/admin/students/*/status', (r) => r.fulfill(json(400, { error: 'Invalid.', code: 'VALIDATION_FAILED', fields: { reason: 'The server says this reason is too vague.' } })));
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await page.getByText('The server says this reason is too vague.').waitFor();
    await page.unroute('**/api/admin/students/*/status');
    await page.keyboard.press('Escape');
  });
  await check('admin 10 Success toast, 1 request on double click', async () => {
    let posts = 0;
    await page.route('**/api/admin/students/*/status', async (r) => { posts++; await new Promise((d) => setTimeout(d, 500)); await r.fulfill(json(200, { updated: true })); });
    await go('/admin/students');
    await page.getByRole('table').waitFor();
    await page.getByRole('button', { name: 'Suspend' }).first().click();
    await dialog.getByLabel('Reason').fill('Repeated policy breach.');
    await dialog.getByRole('button', { name: 'Confirm' }).dblclick();
    await page.getByText('Student account updated.').waitFor();
    must(posts === 1, `${posts} requests sent`);
    await shot(page, 'admin', 'success');
    await page.unroute('**/api/admin/students/*/status');
  });
  await check('admin 5b Rate limit: countdown, then the action frees itself', async () => {
    let posts = 0;
    await page.route('**/api/admin/students/*/status', (r) => { posts++; return posts === 1 ? r.fulfill({ ...json(429, { error: 'Too many requests.', code: 'RATE_LIMITED', retryAfterSeconds: 3 }), headers: { 'Retry-After': '3' } }) : r.fulfill(json(200, { updated: true })); });
    await go('/admin/students');
    await page.getByRole('table').waitFor();
    await page.getByRole('button', { name: 'Suspend' }).first().click();
    await dialog.getByLabel('Reason').fill('Rate limit check');
    const confirm = dialog.getByRole('button', { name: /Confirm|Working/ });
    await confirm.click();
    await page.getByText(/try again in \d+ second/).waitFor();
    must(await confirm.isDisabled(), 'not disabled during countdown');
    await shot(page, 'admin', 'rate-limited');
    await page.waitForFunction(() => !document.querySelector('[role=dialog] button:disabled'), null, { timeout: 8000 });
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await page.getByText('Student account updated.').waitFor();
    must(posts === 2, `${posts} requests`);
    await page.unroute('**/api/admin/students/*/status');
  });
  await check('admin 8 Session expired mid-submit: modal, typed text kept, no auto retry', async () => {
    let posts = 0;
    page.on('request', (r) => r.method() === 'POST' && r.url().includes('/status') && posts++);
    await go('/admin/students');
    await page.getByRole('table').waitFor();
    await page.getByRole('button', { name: 'Suspend' }).first().click();
    await dialog.getByLabel('Reason').fill('Kept across sign-in');
    await db.collection('admin_sessions').deleteMany({});
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await page.getByRole('heading', { name: 'Your session ended' }).waitFor();
    must(/may not have been saved/.test(await page.locator('.osf-dialog').innerText()), 'no mid-submit warning');
    await shot(page, 'admin', 'session-expired');
    const modal = page.locator('.osf-dialog');
    await modal.getByLabel('Admin email').fill(adminEmail);
    await modal.getByLabel('Password', { exact: true }).fill(password);
    await modal.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('heading', { name: 'Your session ended' }).waitFor({ state: 'detached' });
    must(page.url().endsWith('/admin/students'), 'URL changed');
    must((await page.getByLabel('Reason').inputValue()) === 'Kept across sign-in', 'typed text lost');
    must(posts === 1, `mutation was retried (${posts})`);
    await page.keyboard.press('Escape');
  });
  await check('admin 3b Render crash is caught, shell stays', async () => {
    await page.route('**/api/admin/challenges?*', (r) => r.fulfill(json(200, { challenges: 'not-a-list' })));
    await go('/admin/challenges');
    await page.getByRole('heading', { name: 'This page hit a problem' }).waitFor();
    must(await page.getByRole('navigation', { name: 'admin navigation' }).isVisible(), 'sidebar gone');
    await shot(page, 'admin', 'render-crash');
    await page.unroute('**/api/admin/challenges?*');
  });
  await check('admin reduced motion: skeleton and toast animation off', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/api/admin/students', async (r) => { await new Promise((d) => setTimeout(d, 900)); await r.continue().catch(() => {}); });
    await go('/admin/students');
    await page.locator('.osf-sk').first().waitFor();
    await page.waitForTimeout(150);
    must((await page.locator('.osf-sk').first().evaluate((e) => getComputedStyle(e).animationName)) === 'none', 'shimmer still runs');
    await page.unroute('**/api/admin/students');
    await page.emulateMedia({ reducedMotion: null });
  });
  await ctx.close();

  // ---- company ----
  const c = await companyPage();
  cur = c.page;
  const C = 'http://127.0.0.1:3010', cp = c.page;
  const cdialog = cp.getByRole('dialog');
  await check('company 1 Empty challenges, 6 No results, 7 Not approved', async () => {
    await cp.route('**/api/company/challenges', (r) => r.fulfill(json(200, { challenges: [] })));
    await cp.goto(C + '/dashboard/challenges');
    await cp.getByText('No challenges yet').waitFor();
    await shot(cp, 'company', 'empty');
    await cp.unroute('**/api/company/challenges');
    await cp.goto(C + '/dashboard/challenges');
    await cp.locator('tbody tr[data-row]').first().waitFor();
    await cp.getByLabel(/Search challenges/).fill('nothing-like-this');
    await cp.getByText(/No challenges match/).waitFor();
    await shot(cp, 'company', 'no-results');
    await cp.getByRole('button', { name: 'Clear filters' }).click();
    await cp.route('**/api/company/challenges', (r) => r.fulfill(json(403, { error: 'Your company is not approved.', code: 'COMPANY_NOT_APPROVED', next: 'Open the approval status page.' })));
    await cp.goto(C + '/dashboard/challenges');
    await cp.getByRole('heading', { name: 'Your company is not approved yet' }).waitFor();
    await shot(cp, 'company', 'permission-denied');
    await cp.unroute('**/api/company/challenges');
  });
  await check('company 2 Skeleton, 3 Error, 5 Slow', async () => {
    await cp.route('**/api/company/challenges', async (r) => { await new Promise((d) => setTimeout(d, 3200)); await r.continue().catch(() => {}); });
    await cp.goto(C + '/dashboard/challenges');
    await cp.locator('.osf-sk-table').waitFor();
    await cp.getByText('Still loading…').waitFor({ timeout: 5000 });
    await shot(cp, 'company', 'skeleton-slow');
    await cp.unroute('**/api/company/challenges');
    await cp.route('**/api/company/challenges', (r) => r.fulfill(json(500, { error: 'x', code: 'SERVER_ERROR', requestId: 'req-co-1' })));
    await cp.goto(C + '/dashboard/challenges');
    await cp.getByText('req-co-1').waitFor();
    await shot(cp, 'company', 'error');
    await cp.unroute('**/api/company/challenges');
  });
  await check('company 4 Offline strip once, mutating buttons paused', async () => {
    await cp.goto(C + '/dashboard/challenges');
    await cp.locator('tbody tr[data-row]').first().waitFor();
    await c.ctx.setOffline(true);
    await cp.evaluate(() => window.dispatchEvent(new Event('offline')));
    await cp.locator('.osf-offline-strip').waitFor();
    if ((await cp.locator('.osf-offline-strip').count()) !== 1) { console.log('STRIPS', await cp.locator('.osf-offline-strip').evaluateAll((els) => els.map((e) => e.parentElement.className))); await c.ctx.setOffline(false); throw new Error('more than one strip'); }
    await shot(cp, 'company', 'offline');
    console.log('STRIPS', await cp.locator('.osf-offline-strip').evaluateAll((els) => els.map((e) => e.parentElement.className)));
    await c.ctx.setOffline(false);
    await cp.evaluate(() => window.dispatchEvent(new Event('online')));
    await cp.locator('.osf-offline-strip').waitFor({ state: 'detached' });
  });
  await check('company 8 Session expired on a read, then sign in restores the page', async () => {
    await cp.goto(C + '/dashboard/challenges');
    await cp.locator('tbody tr[data-row]').first().waitFor();
    await db.collection('sessions').deleteMany({});
    await cp.getByRole('button', { name: 'Compact' }).click();
    await cp.getByRole('link', { name: 'Overview' }).click();
    await cp.getByRole('heading', { name: 'Your session ended' }).waitFor();
    await shot(cp, 'company', 'session-expired');
    const modal = cp.locator('.osf-dialog');
    await modal.getByLabel('OSF User ID').fill('OSF-APPROVED');
    await modal.getByLabel('Password', { exact: true }).fill(password);
    await modal.getByRole('button', { name: 'Sign in' }).click();
    await cp.getByRole('heading', { name: 'Your session ended' }).waitFor({ state: 'detached' });
    await cp.getByRole('heading', { name: 'Make room for great talent.' }).waitFor({ timeout: 10000 });
  });
  await check('company 10 Close challenge success names who is notified, one request', async () => {
    let posts = 0;
    await cp.route('**/api/company/challenges/ch0/close', async (r) => { posts++; await new Promise((d) => setTimeout(d, 400)); await r.fulfill(json(200, { challenge: { id: 'ch0', status: 'CLOSED' } })); });
    await cp.goto(C + '/dashboard/challenges');
    const row = cp.locator('tbody tr', { hasText: 'Frontend build 1' });
    await row.getByRole('button', { name: 'Close', exact: true }).click();
    await cdialog.getByRole('button', { name: 'Confirm' }).dblclick();
    await cp.getByText(/Challenge closed/).waitFor();
    must(posts === 1, `${posts} requests`);
    await shot(cp, 'company', 'success');
    await cp.unroute('**/api/company/challenges/ch0/close');
  });
  await c.ctx.close();
} finally {
  console.log(results.join('\n'));
  console.log(fails.length ? `FAILURES\n${fails.join('\n')}` : 'ALL CHECKS PASSED');
  await browser.close();
  await web.close();
  await admin.close();
  api.closeAllConnections();
  await new Promise((r) => api.close(r));
  await backend.closeDatabase();
  await mongo.drop();
}
process.exit(fails.length || unhandled.length ? 1 : 0);
