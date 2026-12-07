// Real UI/API checks using an isolated Mongo database; never touches development data.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';
import { createServer as createVite } from 'vite';
import { useThrowawayDb } from '../../../server/testSupport/mongo.js';
import { workflowFixture } from '../../../server/testSupport/workflowFixture.js';

process.env.NODE_ENV = 'test';
process.env.APP_ORIGIN = 'http://127.0.0.1:3214';
process.env.ADMIN_APP_ORIGIN = 'http://127.0.0.1:3215';
process.env.OTP_HMAC_SECRET = 'nine-bugs-isolated-only-secret-at-least-32';
const root = fileURLToPath(new URL('../../..', import.meta.url));
const mongo = await useThrowawayDb();
if (!mongo) throw new Error('Isolated MongoDB required');
let backend, api, web, admin, browser, activePage;
const requested = process.argv.find(a => a.startsWith('--issue='))?.split('=')[1] || '01';
try {
  backend = await import('../../../server/index.js');
  backend.app.set('trust proxy', 'loopback');
  api = createServer(backend.app);
  await new Promise(r => api.listen(0, '127.0.0.1', r));
  const vite = async (port, mode) => {
    const v = await createVite({ root: resolve(root, 'client'), configFile: resolve(root, 'client/vite.config.js'), mode,
      server: { port, strictPort: true, host: '127.0.0.1', proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}`, changeOrigin: false } } } });
    await v.listen(); return v;
  };
  web = await vite(3214, 'test'); admin = await vite(3215, 'admin');
  browser = await chromium.launch({ channel: 'msedge' });
  const f = await workflowFixture(mongo.db);
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'osf_admin_session', value: f.adminCookie.split('=')[1], url: process.env.ADMIN_APP_ORIGIN }]);
  const page = await ctx.newPage();
  activePage = page;
  page.setDefaultTimeout(15000);
  if (requested === '01') {
    let calls = 0;
    page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/close')) calls++; });
    for (const [view, status] of [['Table', 'PUBLISHED'], ['Cards', 'PAUSED']]) {
      await mongo.db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { status } });
      await page.goto(`${process.env.ADMIN_APP_ORIGIN}/admin/challenges`);
      await page.getByRole('button', { name: view, exact: true }).click();
      const before = await (await ctx.request.get(`${process.env.ADMIN_APP_ORIGIN}/api/admin/dashboard`)).json();
      await page.getByRole('button', { name: 'Close challenge', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText('Started participants keep their effective submission window');
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(calls, view === 'Table' ? 0 : 1);
      await page.getByRole('button', { name: 'Close challenge', exact: true }).click();
      await expect(dialog.getByLabel('Closure reason', { exact: true })).toHaveAttribute('maxlength', '2000');
      for (const reason of ['', ' ', 'x']) {
        await dialog.getByLabel('Closure reason', { exact: true }).fill(reason);
        await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
        await expect(dialog).toContainText('Enter a reason of 2–2000 characters.');
      }
      await dialog.getByLabel('Closure reason', { exact: true }).fill(`  ${view} verified closure  `);
      await dialog.getByRole('button', { name: 'Confirm', exact: true }).evaluate(b => { b.click(); b.click(); });
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Close challenge', exact: true })).toHaveCount(0);
      await page.getByText('Requirements', { exact: true }).click();
      await expect(page.getByText(`Closed by OSF administration: ${view} verified closure`, { exact: true })).toBeVisible();
      assert.equal((await mongo.db.collection('challenges').findOne({ _id: f.challenge })).closed_reason, `${view} verified closure`);
      const after = await (await ctx.request.get(`${process.env.ADMIN_APP_ORIGIN}/api/admin/dashboard`)).json();
      assert.equal(after.activeChallenges, before.activeChallenges - (status === 'PUBLISHED' ? 1 : 0));
      await page.reload();
      await expect(page.locator('.ap-table-wrap, .ap-board').getByText('Closed', { exact: true })).toBeVisible();
    }
    assert.equal(calls, 2, 'one request per double-click confirmation');
    for (const status of ['DRAFT', 'CLOSED', 'ARCHIVED', 'SUSPENDED']) {
      await mongo.db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { status } });
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Challenge monitor', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Close challenge', exact: true })).toHaveCount(0);
    }
    // A failed request keeps the dialog and the persisted record unchanged.
    await mongo.db.collection('challenges').updateOne({ _id: f.challenge }, { $set: { status: 'PUBLISHED' } });
    await page.reload();
    await page.getByRole('button', { name: 'Close challenge', exact: true }).click();
    await page.getByLabel('Closure reason', { exact: true }).fill('Keep this reason after failure');
    await page.route('**/api/admin/challenges/*/close', r => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Closure conflict, refresh the challenge.', code: 'CONFLICT' }) }));
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Closure conflict, refresh the challenge.');
    assert.equal((await mongo.db.collection('challenges').findOne({ _id: f.challenge })).status, 'PUBLISHED');
    console.log('PASS issue 01: table/card closure, validation, cancel, duplicate click, metadata, forbidden statuses and useful failure');
  }
  if (requested === '02') {
    await mongo.db.collection('challenges').deleteMany({});
    const template = { company_id: f.company, status: 'PUBLISHED', overall_deadline: new Date(Date.now() + 86400000).toISOString(), created_at: new Date().toISOString() };
    await mongo.db.collection('challenges').insertMany(Array.from({ length: 151 }, (_, i) => ({ ...template, _id: `page-${String(i).padStart(3, '0')}`, role_title: `Pagination challenge ${String(i).padStart(3, '0')}` })));
    for (const view of ['Table', 'Cards']) {
      await page.goto(`${process.env.ADMIN_APP_ORIGIN}/admin/challenges`);
      await page.getByRole('button', { name: view, exact: true }).click();
      const seen = [];
      for (let n = 1; n <= 6; n++) {
        const rows = page.locator(view === 'Table' ? 'tbody tr' : '.ap-board article');
        await expect(rows.first()).toContainText(`Pagination challenge ${String((n - 1) * 30).padStart(3, '0')}`);
        await expect(rows).toHaveCount(n === 6 ? 1 : 30);
        const titles = await rows.locator(view === 'Table' ? 'td:first-child strong' : 'h2').allTextContents();
        seen.push(...titles);
        await expect(page.getByText(`Page ${n} of 6 (151 total)`, { exact: true })).toBeVisible();
        if (n < 6) await page.getByRole('button', { name: 'Next', exact: true }).click();
      }
      assert.equal(new Set(seen).size, 151);
      await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
      await page.getByLabel('Search title', { exact: true }).fill('challenge 150');
      await expect(page.getByText('Pagination challenge 150', { exact: true })).toBeVisible();
      await expect(page.getByText('Page 1 of 1 (1 total)', { exact: true })).toBeVisible();
      await page.getByLabel('Status', { exact: true }).selectOption('PAUSED');
      await expect(page.getByText('No challenges match', { exact: false })).toBeVisible();
      await page.getByLabel('Status', { exact: true }).selectOption('PUBLISHED');
      await expect(page.getByText('Pagination challenge 150', { exact: true })).toBeVisible();
      await page.route('**/api/admin/challenges?*', async r => {
        if (new URL(r.request().url()).searchParams.get('search') === 'challenge 149') await new Promise(resolve => setTimeout(resolve, 800));
        await r.continue().catch(() => {});
      });
      await page.getByLabel('Search title', { exact: true }).fill('challenge 149');
      await page.getByLabel('Search title', { exact: true }).fill('challenge 150');
      await expect(page.getByText('Pagination challenge 150', { exact: true })).toBeVisible();
      await page.waitForTimeout(1000);
      await expect(page.getByText('Pagination challenge 149', { exact: true })).toHaveCount(0);
      await page.unroute('**/api/admin/challenges?*');
    }
    await page.getByLabel('Search title', { exact: true }).fill('');
    await page.getByLabel('Status', { exact: true }).selectOption('ACTIVE');
    for (let n = 1; n < 6; n++) {
      await expect(page.getByText(`Page ${n} of 6 (151 total)`, { exact: true })).toBeVisible();
      await expect(page.locator('.ap-board article').first()).toContainText(`Pagination challenge ${String((n - 1) * 30).padStart(3, '0')}`);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
    }
    await expect(page.getByText('Pagination challenge 150', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Close challenge', exact: true }).click();
    await page.getByLabel('Closure reason', { exact: true }).fill('Later page closure');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByText('Page 5 of 5 (150 total)', { exact: true })).toBeVisible();
    assert.equal((await mongo.db.collection('challenges').findOne({ _id: 'page-150' })).status, 'CLOSED');
    await mongo.db.collection('challenges').deleteMany({});
    await page.reload();
    await expect(page.getByText('No challenges have been created yet', { exact: true })).toBeVisible();
    await mongo.db.collection('challenges').insertOne({ ...template, _id: 'only-one', role_title: 'Single record' });
    await page.reload();
    await expect(page.getByText('Page 1 of 1 (1 total)', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
    console.log('PASS issue 02: 151 unique challenges over six 30-row pages in table/cards, global search, combined filters and page reset');
  }
  if (requested === '03') {
    const crashes = [];
    page.on('pageerror', e => crashes.push(e.message));
    const original = await mongo.db.collection('challenges').findOne({ _id: f.challenge });
    const iso = ms => new Date(ms).toISOString(), now = Date.now();
    await mongo.db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'IN_PROGRESS', started_at: iso(now - 3600000), individual_deadline: iso(now + 3600000) } });
    for (const [id, status, deadline] of [['expired', 'IN_PROGRESS', now - 3600000], ['submitted', 'SUBMITTED', now + 7200000], ['capped', 'SUBMITTED', now + 7200000]]) {
      await mongo.db.collection('challenges').insertOne({ ...original, _id: `deadline-${id}`, role_title: `Deadline ${id}`, ...(id === 'capped' ? { overall_deadline: iso(now - 1000), status: 'CLOSED' } : {}) });
      await mongo.db.collection('applications').insertOne({ _id: `application-${id}`, student_id: f.student, challenge_id: `deadline-${id}`, status, applied_at: iso(now), started_at: iso(now - 3600000), individual_deadline: iso(deadline) });
      if (status === 'SUBMITTED') await mongo.db.collection('submissions').insertOne({ _id: `submission-${id}`, application_id: `application-${id}`, submitted_at: iso(now - 1000) });
    }
    await ctx.addCookies([{ name: 'osf_student_session', value: f.studentCookie.split('=')[1], url: process.env.APP_ORIGIN }, { name: 'osf_session', value: f.companyCookie.split('=')[1], url: process.env.APP_ORIGIN }]);
    await page.goto(`${process.env.APP_ORIGIN}/student/dashboard`);
    await expect(page.getByRole('button', { name: 'In progress: 1', exact: true })).toBeVisible({ timeout: 25000 });
    await expect(page.locator('.spm-deadlines li')).toHaveCount(1);
    await expect(page.locator('.spm-deadlines')).toContainText('Workflow challenge');
    await page.goto(`${process.env.APP_ORIGIN}/student/applications`);
    await expect(page.locator('.sp-application-card')).toHaveCount(4);
    await expect(page.locator('.sp-application-card').filter({ hasText: 'Deadline expired' })).toContainText('Expired');
    await page.goto(`${process.env.APP_ORIGIN}/student/challenges`);
    await expect(page.getByRole('heading', { name: 'Explore challenges', exact: true })).toBeVisible();
    await expect(page.locator('.sp-challenge-card').first()).toBeVisible({ timeout: 20000 });
    await page.goto(`${process.env.APP_ORIGIN}/student/skills`);
    await expect(page.getByText('No assessments are available yet', { exact: true })).toBeVisible({ timeout: 20000 });
    await page.goto(`${process.env.APP_ORIGIN}/dashboard`);
    await expect(page.getByText('1 submission awaiting evaluation', { exact: true })).toBeVisible();
    assert.deepEqual(crashes, []);
    console.log('PASS issue 03: student ongoing/upcoming and expired history, company capped evaluation queue in actual UI');
  }
  if (requested === '04') {
    await page.goto(`${process.env.ADMIN_APP_ORIGIN}/admin/challenges`);
    await expect(page.getByRole('button', { name: 'Close challenge', exact: true })).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: 'Close challenge', exact: true }).click();
    await page.getByLabel('Closure reason', { exact: true }).fill('Unsaved work survives recovery');
    let probeCalls = 0;
    await page.route('**/api/health', r => { probeCalls++; return r.abort('failed'); });
    await page.route('**/api/admin/challenges?outage=*', r => r.abort('failed'));
    await page.evaluate(async () => {
      const http = await import('/src/ui/states/http.js');
      for (let n = 0; n < 2; n++) await http.osfFetch(`/api/admin/challenges?outage=${n}`).catch(() => {});
    });
    await expect(page.locator('.osf-offline-strip')).toBeVisible();
    assert.equal(await page.evaluate(() => navigator.onLine), true);
    await page.unroute('**/api/health');
    await page.unroute('**/api/admin/challenges?outage=*');
    // No browser online event and no unrelated read: the shared monitor must recover itself.
    await expect(page.locator('.osf-offline-strip')).toHaveCount(0, { timeout: 12000 });
    await expect(page.getByLabel('Closure reason', { exact: true })).toHaveValue('Unsaved work survives recovery');
    assert.ok(probeCalls <= 5, 'bounded probe frequency');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    assert.equal((await mongo.db.collection('challenges').findOne({ _id: f.challenge })).status, 'CLOSED');
    await page.route('**/api/health', r => r.abort('failed'));
    await ctx.setOffline(true);
    await expect(page.locator('.osf-offline-strip')).toBeVisible();
    await ctx.setOffline(false);
    const retry = page.getByRole('button', { name: 'Retry connection', exact: true });
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(page.locator('.osf-offline-strip')).toBeVisible();
    await expect(retry).toBeEnabled();
    await page.unroute('**/api/health');
    let manualProbes = 0;
    await page.route('**/api/health', async r => { manualProbes++; await new Promise(resolve => setTimeout(resolve, 100)); await r.continue(); });
    await retry.evaluate(b => { b.click(); b.click(); });
    await expect(page.locator('.osf-offline-strip')).toHaveCount(0);
    assert.equal(manualProbes, 1);
    await page.unroute('**/api/health');
    await ctx.addCookies([{ name: 'osf_student_session', value: f.studentCookie.split('=')[1], url: process.env.APP_ORIGIN }, { name: 'osf_session', value: f.companyCookie.split('=')[1], url: process.env.APP_ORIGIN }]);
    for (const [role, path, field] of [['company', '/dashboard/company', 'Company name'], ['student', '/student/profile', 'Full name']]) {
      await page.goto(`${process.env.APP_ORIGIN}${path}`);
      const input = page.getByLabel(field, { exact: true });
      await expect(input).toBeVisible({ timeout: 20000 });
      await input.fill(`Unsaved ${role} text`);
      await page.route('**/api/health', r => r.abort('failed'));
      await page.route('**/api/health?outage=*', r => r.abort('failed'));
      await page.evaluate(async () => {
        const http = await import('/src/ui/states/http.js');
        for (let n = 0; n < 2; n++) await http.osfFetch(`/api/health?outage=${n}`).catch(() => {});
      });
      await expect(page.locator('.osf-offline-strip')).toBeVisible();
      await page.unroute('**/api/health');
      await page.unroute('**/api/health?outage=*');
      await expect(page.locator('.osf-offline-strip')).toHaveCount(0, { timeout: 12000 });
      await expect(input).toHaveValue(`Unsaved ${role} text`);
    }
    console.log('PASS issue 04: server-only recovery without online event, unsaved text retained and new manual write succeeds');
  }
  if (requested === '05') {
    const secret = 'OVERSIGHT_PRIVATE_SENTINEL';
    await mongo.db.collection('students').updateOne({ _id: f.student }, { $set: { email: secret, college: secret, resume_reference: secret } });
    await mongo.db.collection('applications').updateOne({ _id: f.application }, { $set: { candidate_notes: secret, candidate_outcome: 'SELECTED' } });
    await mongo.db.collection('evaluations').insertOne({ _id: 'oversight-evaluation', application_id: f.application, publication_status: 'PUBLISHED', weighted_total: 80, scores: [{ criterionId: '1', marks: 8 }], feedback: 'Published oversight feedback', internal_notes: secret });
    await mongo.db.collection('submissions').insertOne({ _id: 'oversight-submission', application_id: f.application, submitted_at: new Date().toISOString(), github_url: secret, supporting_information: secret, file_reference: 'oversight-file' });
    await mongo.db.collection('submission_files').insertOne({ _id: 'oversight-file', application_id: f.application, mime_type: 'text/plain', size_bytes: 1234, storage_path: secret });
    await page.goto(`${process.env.ADMIN_APP_ORIGIN}/admin`);
    await page.getByRole('link', { name: 'Applications', exact: true }).click();
    await page.getByRole('button', { name: 'Details', exact: true }).click();
    await expect(page.getByText('Published oversight feedback', { exact: false })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('text/plain · 1 KB', { exact: true })).toBeVisible();
    assert.equal((await page.locator('body').innerText()).includes(secret), false);
    await mongo.db.collection('evaluations').updateOne({ _id: 'oversight-evaluation' }, { $set: { publication_status: 'DRAFT', feedback: secret } });
    await page.reload();
    await expect(page.getByText('No published evaluation yet', { exact: true })).toBeVisible();
    assert.equal((await page.locator('body').innerText()).includes(secret), false);
    await page.getByRole('button', { name: 'Back to applications', exact: true }).click();
    await page.route('**/api/admin/export/applications.csv*', r => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Export temporarily unavailable.', code: 'SERVER_ERROR' }) }));
    await page.getByText('Export CSV', { exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Export temporarily unavailable.');
    await page.unroute('**/api/admin/export/applications.csv*');
    await page.getByLabel('Search student name', { exact: true }).fill('Workflow');
    await page.getByLabel('Status', { exact: true }).selectOption('ACCEPTED');
    await page.getByLabel('Outcome', { exact: true }).selectOption('SELECTED');
    const exports = [];
    page.on('request', r => { if (r.url().includes('/api/admin/export/')) exports.push(new URL(r.url())); });
    let downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV', exact: true }).evaluate(b => { b.click(); b.click(); });
    let download = await downloadPromise;
    const applicationsPath = resolve(root, 'artifacts/nine-admin-applications.csv');
    await download.saveAs(applicationsPath);
    let csv = await readFile(applicationsPath, 'utf8');
    assert.equal(exports.length, 1); assert.equal(csv.split('\r\n').length, 2); assert.equal(csv.includes(secret), false);
    for (const [key, value] of [['search', 'Workflow'], ['status', 'ACCEPTED'], ['outcome', 'SELECTED']]) assert.equal(exports[0].searchParams.get(key), value);
    assert.equal(exports[0].searchParams.has('page'), false); assert.equal(exports[0].searchParams.has('limit'), false);
    await page.route('**/api/admin/export/applications.csv*', r => r.fulfill({ status: 200, contentType: 'text/csv', headers: { 'X-Export-Truncated': 'true', 'X-Export-Row-Limit': '5000', 'Content-Disposition': 'attachment; filename="admin-applications-truncated.csv"' }, body: '"Challenge","Student name"\r\n"UI truncation check","Student"' }));
    downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
    download = await downloadPromise;
    assert.equal(download.suggestedFilename(), 'admin-applications-truncated.csv');
    await expect(page.getByRole('status').filter({ hasText: '5,000' })).toContainText('matching records');
    await page.unroute('**/api/admin/export/applications.csv*');
    await page.goto(`${process.env.ADMIN_APP_ORIGIN}/admin/challenges`);
    await page.getByLabel('Search title', { exact: true }).fill('Workflow');
    await page.getByLabel('Status', { exact: true }).selectOption('ACTIVE');
    downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
    download = await downloadPromise;
    const challengesPath = resolve(root, 'artifacts/nine-admin-challenges.csv');
    await download.saveAs(challengesPath);
    csv = await readFile(challengesPath, 'utf8');
    assert.equal(csv.split('\r\n').length, 2); assert.equal(csv.includes(secret), false);
    assert.equal(exports.at(-1).searchParams.get('status'), 'ACTIVE');
    assert.equal(exports.at(-1).searchParams.get('search'), 'Workflow');
    const template = await mongo.db.collection('challenges').findOne({ _id: f.challenge });
    const stamp = new Date().toISOString();
    await mongo.db.collection('challenges').insertMany(Array.from({ length: 50 }, (_, i) => ({ ...template, _id: `inspection-challenge-${i}`, role_title: `Oversight page ${String(i).padStart(3, '0')}` })));
    await mongo.db.collection('applications').insertMany(Array.from({ length: 50 }, (_, i) => ({ _id: `inspection-${String(i).padStart(3, '0')}`, student_id: f.student, challenge_id: `inspection-challenge-${i}`, status: i % 2 ? 'ACCEPTED' : 'PENDING', applied_at: stamp })));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${process.env.ADMIN_APP_ORIGIN}/admin/applications`);
    const seen = [];
    for (let n = 1; n <= 3; n++) {
      const rows = page.locator('tbody tr');
      await expect(rows.first()).toContainText(n === 3 ? 'Workflow challenge' : `Oversight page ${String((n - 1) * 25).padStart(3, '0')}`);
      await expect(rows).toHaveCount(n === 3 ? 1 : 25);
      await expect(page.getByText(`Page ${n} of 3 (51 total)`, { exact: true })).toBeVisible();
      seen.push(...await rows.locator('td:nth-child(2) strong').allTextContents());
      if (n < 3) await page.getByRole('button', { name: 'Next', exact: true }).click();
    }
    assert.equal(new Set(seen).size, 51);
    await page.getByLabel('Status', { exact: true }).selectOption('PENDING');
    await expect(page.locator('tbody tr')).toHaveCount(25);
    await page.getByLabel('Search student name', { exact: true }).fill('No matching student');
    await expect(page.getByText('No applications match', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Clear search', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(25);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    console.log('PASS issue 05: navigation, safe published-only detail, both filtered CSV downloads, failure/truncation, duplicate guard and responsive view');
  }
  if (requested === '06') {
    const { hashPassword } = await import('../../../server/security.js');
    const password = 'NineBugOnly!2026', hash = await hashPassword(password), other = await workflowFixture(mongo.db);
    for (const owner of [f, other]) {
      for (const [collection, id] of [['users', owner.user], ['student_users', owner.account], ['admin_users', owner.admin]]) await mongo.db.collection(collection).updateOne({ _id: id }, { $set: { password_hash: hash } });
    }
    await ctx.addCookies([{ name: 'osf_student_session', value: f.studentCookie.split('=')[1], url: process.env.APP_ORIGIN }, { name: 'osf_session', value: f.companyCookie.split('=')[1], url: process.env.APP_ORIGIN }]);
    for (const role of ['student', 'company', 'admin']) {
      await ctx.setExtraHTTPHeaders({ 'x-forwarded-for': `192.0.2.${role === 'student' ? 51 : role === 'company' ? 52 : 53}` });
      const origin = role === 'admin' ? process.env.ADMIN_APP_ORIGIN : process.env.APP_ORIGIN;
      const path = role === 'student' ? '/student/profile' : role === 'company' ? '/dashboard/company' : '/admin/challenges';
      const login = role === 'student' ? '/student/login' : role === 'company' ? '/login' : '/admin/login';
      const home = role === 'student' ? '/student/dashboard' : role === 'company' ? '/dashboard' : '/admin';
      const resource = role === 'admin' ? '/admin/challenges' : role === 'student' ? '/student/profile' : '/company/profile';
      const collection = role === 'admin' ? 'admin_sessions' : role === 'student' ? 'student_sessions' : 'sessions';
      const key = role === 'admin' ? 'admin_id' : role === 'student' ? 'student_user_id' : 'user_id';
      const owner = role === 'admin' ? f.admin : role === 'student' ? f.account : f.user;
      const label = role === 'admin' ? 'Admin email' : role === 'student' ? 'Email address' : 'OSF User ID';
      const idFor = account => role === 'admin' ? `${account.admin}@example.test` : role === 'student' ? `${account.account}@example.test` : `OSF-${account.user}`;
      const fresh = await browser.newContext(), visitor = await fresh.newPage();
      await visitor.goto(origin + path); await expect(visitor).toHaveURL(new RegExp(`${login}$`), { timeout: 20000 }); await fresh.close();
      await page.goto(origin + path);
      if (role === 'admin') await page.getByRole('button', { name: 'Close challenge', exact: true }).filter({ visible: true }).first().click();
      const field = page.getByLabel(role === 'student' ? 'Full name' : role === 'company' ? 'Company name' : 'Closure reason', { exact: true });
      await field.fill(`UNSAVED_${role}_OWNER_ONE`);
      for (const account of [f, other]) {
        await mongo.db.collection(collection).deleteMany({ [key]: owner });
        await page.evaluate(async resource => { const api = await import('/src/workspace/api.js'); await api.request(resource).catch(() => {}); }, resource);
        const dialog = page.getByRole('dialog', { name: 'Your session ended', exact: true });
        await expect(dialog).toBeVisible();
        if (role === 'company') {
          const approvalExpired = page.waitForResponse(r => r.url().endsWith('/api/company/approval') && r.status() === 401);
          await page.evaluate(() => window.dispatchEvent(new Event('focus')));
          await approvalExpired;
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        }
        await page.keyboard.press('Escape');
        await expect(dialog).toBeVisible();
        await expect(field).toHaveValue(`UNSAVED_${role}_OWNER_ONE`);
        await expect(field).not.toBeVisible();
        await dialog.getByLabel(label, { exact: true }).fill(idFor(account));
        if (account === f) {
          await dialog.getByLabel('Password', { exact: true }).fill('IncorrectOnly!2026');
          await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
          await expect(dialog.getByRole('alert')).toBeVisible();
          await expect(field).toHaveValue(`UNSAVED_${role}_OWNER_ONE`);
        }
        await dialog.getByLabel('Password', { exact: true }).fill(password);
        await dialog.getByRole('button', { name: 'Show password', exact: true }).click();
        await expect(dialog.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
        await dialog.getByLabel('Password', { exact: true }).press('Escape');
        await expect(dialog.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password');
        if (role !== 'admin' && account === f) await dialog.getByRole('checkbox', { name: 'Remember me', exact: true }).check();
        if (role === 'admin') await expect(dialog.getByRole('checkbox')).toHaveCount(0);
        await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
        if (account === f) {
          await expect(dialog).toHaveCount(0, { timeout: 20000 });
          await expect(page).toHaveURL(origin + path);
          await expect(field).toHaveValue(`UNSAVED_${role}_OWNER_ONE`);
          if (role !== 'admin') {
            const session = await mongo.db.collection(collection).findOne({ [key]: owner });
            assert.ok(session.expires_at - Date.now() > 29 * 86400000, 'Remember Me retains the existing30-day rule');
          }
        } else {
          await expect(page).toHaveURL(origin + home, { timeout: 20000 });
          assert.equal(await page.locator('input, textarea').evaluateAll(els => els.some(e => e.value.includes('OWNER_ONE'))), false);
        }
      }
      await page.evaluate(role => {
        import('/src/workspace/api.js').then(api => api.mutate(role === 'company' ? '/auth/logout-all' : `/${role}/auth/logout-all`)).catch(() => {});
      }, role);
      await expect(page).toHaveURL(origin + login, { timeout: 20000 });
      assert.equal(await page.evaluate(role => sessionStorage.getItem(`osf-authed-${role}`), role), null);
    }
    const loginAs = async role => {
      await ctx.setExtraHTTPHeaders({ 'x-forwarded-for': `192.0.2.${role === 'student' ? 61 : role === 'company' ? 62 : 63}` });
      const origin = role === 'admin' ? process.env.ADMIN_APP_ORIGIN : process.env.APP_ORIGIN;
      const prefix = role === 'company' ? '/auth' : `/${role}/auth`;
      await ctx.request.post(`${origin}/api${prefix}/logout`);
      await page.goto(origin + (role === 'company' ? '/login' : `/${role}/login`));
      await page.getByLabel(role === 'company' ? 'OSF User ID' : role === 'admin' ? 'Admin email' : 'Email address', { exact: true }).fill(role === 'company' ? `OSF-${f.user}` : `${role === 'admin' ? f.admin : f.account}@example.test`);
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page).toHaveURL(origin + (role === 'company' ? '/dashboard' : role === 'admin' ? '/admin' : '/student/dashboard'), { timeout: 20000 });
    };
    const expire = async role => mongo.db.collection(role === 'company' ? 'sessions' : role === 'admin' ? 'admin_sessions' : 'student_sessions').deleteMany({ [role === 'company' ? 'user_id' : role === 'admin' ? 'admin_id' : 'student_user_id']: role === 'company' ? f.user : role === 'admin' ? f.admin : f.account });
    const recover = async role => {
      const dialog = page.getByRole('dialog', { name: 'Your session ended', exact: true });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel(role === 'company' ? 'OSF User ID' : role === 'admin' ? 'Admin email' : 'Email address', { exact: true }).fill(role === 'company' ? `OSF-${f.user}` : `${role === 'admin' ? f.admin : f.account}@example.test`);
      await dialog.getByLabel('Password', { exact: true }).fill(password);
      const sessionsRefreshed = role === 'admin' ? page.waitForResponse(r => r.url().endsWith('/api/admin/auth/sessions') && r.status() === 200) : null;
      await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(dialog).toHaveCount(0, { timeout: 20000 });
      if (sessionsRefreshed) await sessionsRefreshed;
    };
    // Real interrupted writes: no mutation is automatically replayed after reauthentication.
    await loginAs('company');
    await page.goto(`${process.env.APP_ORIGIN}/dashboard/challenges/new`);
    for (const [label, value] of [['Challenge title', 'Creation context retained'], ['Domain', 'Software'], ['Required skills (comma separated)', 'Node'], ['Problem statement', 'Build an accessible product and document the working solution.'], ['Expected deliverables', 'Source code and documentation.']]) await page.getByLabel(label, { exact: true }).fill(value);
    let writes = 0;
    const countCreate = r => { if (r.method() === 'POST' && r.url().endsWith('/api/company/challenges')) writes++; };
    page.on('request', countCreate);
    await expire('company');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await recover('company');
    await expect(page.getByLabel('Challenge title', { exact: true })).toHaveValue('Creation context retained');
    assert.equal(writes, 1); assert.equal(await mongo.db.collection('challenges').countDocuments({ role_title: 'Creation context retained' }), 0);
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page).toHaveURL(`${process.env.APP_ORIGIN}/dashboard/challenges`);
    assert.equal(writes, 2); page.off('request', countCreate);
    const created = await mongo.db.collection('challenges').findOne({ role_title: 'Creation context retained' });
    await page.goto(`${process.env.APP_ORIGIN}/dashboard/challenges/${created._id}/edit`);
    await page.getByLabel('Challenge title', { exact: true }).fill('Edit context retained');
    await expire('company');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await recover('company');
    await expect(page.getByLabel('Challenge title', { exact: true })).toHaveValue('Edit context retained');
    assert.equal((await mongo.db.collection('challenges').findOne({ _id: created._id })).role_title, 'Creation context retained');
    const now = Date.now();
    await mongo.db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'SUBMITTED', started_at: new Date(now - 86400000).toISOString(), individual_deadline: new Date(now - 3600000).toISOString() } });
    await mongo.db.collection('submissions').insertOne({ _id: 'session-work', application_id: f.application, github_url: 'https://example.test/work', submitted_at: new Date(now - 7200000).toISOString(), supporting_information: 'Original submitted work' });
    await page.goto(`${process.env.APP_ORIGIN}/dashboard/applications/${f.application}`);
    await page.getByLabel(/Quality · maximum/).fill('8');
    await page.getByLabel('Student-visible feedback', { exact: true }).fill('Evaluation context retained');
    await expire('company');
    await page.getByRole('button', { name: 'Save evaluation draft', exact: true }).click();
    await recover('company');
    await expect(page.getByLabel('Student-visible feedback', { exact: true })).toHaveValue('Evaluation context retained');
    assert.equal(await mongo.db.collection('evaluations').countDocuments({ application_id: f.application }), 0);
    await loginAs('student');
    await mongo.db.collection('applications').updateOne({ _id: f.application }, { $set: { individual_deadline: new Date(Date.now() + 3600000).toISOString() } });
    await page.goto(`${process.env.APP_ORIGIN}/student/applications/${f.application}`);
    await page.getByLabel('Supporting information').fill('Submission context retained');
    writes = 0;
    const countSubmission = r => { if (r.method() === 'PUT' && r.url().endsWith(`/applications/${f.application}/submission`)) writes++; };
    page.on('request', countSubmission);
    await expire('student');
    await page.getByRole('button', { name: 'Update submission', exact: true }).click();
    await recover('student');
    await expect(page.getByLabel('Supporting information')).toHaveValue('Submission context retained');
    assert.equal(writes, 1); assert.equal((await mongo.db.collection('submissions').findOne({ application_id: f.application })).supporting_information, 'Original submitted work');
    await page.getByRole('button', { name: 'Update submission', exact: true }).click();
    await expect.poll(async () => (await mongo.db.collection('submissions').findOne({ application_id: f.application })).supporting_information).toBe('Submission context retained');
    assert.equal(writes, 2); page.off('request', countSubmission);
    for (const role of ['student', 'company', 'admin']) {
      await loginAs(role);
      const origin = role === 'admin' ? process.env.ADMIN_APP_ORIGIN : process.env.APP_ORIGIN;
      await page.goto(origin + (role === 'student' ? '/student/settings' : role === 'company' ? '/dashboard/settings' : '/admin/settings'));
      const fields = ['Current password', 'New password', /^Confirm.*password$/i].map(label => page.getByLabel(label, { exact: typeof label === 'string' }));
      for (const field of fields) await field.fill('SensitiveOnly!2026');
      await fields[1].locator('..').getByRole('button').click();
      await expect(fields[1]).toHaveAttribute('type', 'text');
      await expire(role);
      await page.evaluate(async role => { const api = await import('/src/workspace/api.js'); await api.request(role === 'company' ? '/company/profile' : role === 'student' ? '/student/profile' : '/admin/challenges').catch(() => {}); }, role);
      for (const field of fields) await expect(field).toHaveValue('');
      await expect(fields[1]).toHaveAttribute('type', 'password');
      await recover(role);
      for (const field of fields) await expect(field).toHaveValue('');
    }
    await page.locator('tr').filter({ hasText: 'This device' }).getByRole('button', { name: 'Revoke', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page).toHaveURL(`${process.env.ADMIN_APP_ORIGIN}/admin/login`, { timeout: 20000 });
    await expect(page.getByRole('dialog', { name: 'Your session ended', exact: true })).toHaveCount(0);
    console.log('PASS issue 06: fresh access, same-account recovery and different-account cache isolation across all portals');
  }
  if (requested === '06-keys') {
    await page.goto(`${process.env.ADMIN_APP_ORIGIN}/admin/challenges`);
    await page.getByRole('button', { name: 'Close challenge', exact: true }).click();
    await page.getByLabel('Closure reason', { exact: true }).fill('Keyboard context retained');
    await mongo.db.collection('admin_sessions').deleteMany({ admin_id: f.admin });
    await page.evaluate(async () => { const api = await import('/src/workspace/api.js'); await api.request('/admin/challenges').catch(() => {}); });
    const dialog = page.getByRole('dialog', { name: 'Your session ended', exact: true });
    await expect(dialog).toBeVisible();
    const focus = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      assert.equal(await dialog.evaluate(el => el.contains(document.activeElement)), true);
      focus.push(await page.evaluate(() => document.activeElement.outerHTML));
    }
    assert.ok(new Set(focus).size >= 3, 'Tab must advance through the recovery controls, not remain trapped by the old hidden dialog');
    console.log('PASS issue 06: nested recovery dialog Tab advances and remains trapped');
  }
  if (requested === '07') {
    const content = await readFile(resolve(root, 'docs/POLICIES.md'), 'utf8');
    const errors = [], sessions = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (new URL(r.url()).pathname.endsWith('/auth/session')) sessions.push(r.url()); });
    for (const [kind, title, count] of [['terms', 'Terms of Use', 14], ['privacy', 'Privacy Policy', 13]]) {
      const part = content.split(`## ${title}\n`)[1].split('\n## ')[0];
      const words = part.match(/\b[\w'-]+\b/g).length;
      assert.ok(words >= 1800 && words <= 2500);
      const expected = part.split(/^### /m).slice(1).map(s => {
        const [heading, ...lines] = s.split('\n');
        return { heading, body: lines.join('\n').trim().replace(/\s+/g, ' ') };
      });
      assert.equal(expected.length, count);
      for (const width of [360, 768, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(`${process.env.APP_ORIGIN}/${kind}`);
        await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
        await expect(page.locator('time')).toHaveAttribute('datetime', '2026-12-06');
        const toc = page.getByRole('navigation', { name: 'Table of contents', exact: true });
        await expect(toc.locator('a')).toHaveCount(count);
        const sections = page.locator('.ws-policy-content section');
        await expect(sections).toHaveCount(count);
        for (let i = 0; i < count; i++) {
          await expect(sections.nth(i).getByRole('heading')).toHaveText(expected[i].heading);
          assert.equal((await sections.nth(i).locator('p').allTextContents()).join(' ').replace(/\s+/g, ' ').trim(), expected[i].body);
        }
        for (const n of [1, count]) {
          await toc.locator('a').nth(n - 1).click();
          await expect(page).toHaveURL(new RegExp(`#${kind}-${n}$`));
          await expect(page.locator(`#${kind}-${n}`)).toBeVisible();
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      }
      await page.emulateMedia({ media: 'print' });
      assert.equal(await page.evaluate(() => matchMedia('print').matches), true);
      await expect(page.locator('.ws-policy-content section')).toHaveCount(count);
      await expect(page.locator('.osf-policy')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      assert.equal(await page.locator('.osf-policy').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
      assert.equal(await page.locator('.auth-v2-card').evaluate(el => getComputedStyle(el).boxShadow), 'none');
      await page.emulateMedia({ media: 'screen' });
      console.log(`PASS issue 07: ${title}, ${words}words, ${count} complete bodies, first/last anchors, three widths and print`);
    }
    assert.deepEqual(errors, []); assert.deepEqual(sessions, []);
  }
  if (requested === '08-offline') {
    await page.goto(`${process.env.APP_ORIGIN}/terms`);
    await expect(page.getByRole('heading', { name: 'Terms of Use', exact: true })).toBeVisible();
    const result = await page.evaluate(async () => {
      const { uploadBinary } = await import('/src/workspace/api.js');
      const NativeXHR = window.XMLHttpRequest;
      let calls = 0, code = null;
      class FakeXHR {
        upload = {};
        open() {}
        setRequestHeader() {}
        send() { calls++; this.status = 200; this.response = { logoUrl: '/api/company/logo' }; this.onload?.(); }
      }
      window.XMLHttpRequest = FakeXHR;
      window.dispatchEvent(new Event('offline'));
      try { await uploadBinary('/company/logo', new File(['binary'], 'logo.png', { type: 'image/png' })); }
      catch (error) { code = error.code; }
      finally { window.XMLHttpRequest = NativeXHR; }
      return { calls, code };
    });
    assert.deepEqual(result, { calls: 0, code: 'OFFLINE' });
    console.log('PASS issue 08: binary transport refuses offline writes before creating/sending XHR');
  }
  if (requested === '08') {
    const { hashPassword } = await import('../../../server/security.js');
    const password = 'UploadOnly!2026';
    await mongo.db.collection('users').updateOne({ _id: f.user }, { $set: { password_hash: await hashPassword(password) } });
    await mongo.db.collection('applications').updateOne({ _id: f.application }, { $set: { status: 'IN_PROGRESS', started_at: new Date().toISOString(), individual_deadline: new Date(Date.now() + 86400000).toISOString() } });
    await ctx.addCookies([{ name: 'osf_student_session', value: f.studentCookie.split('=')[1], url: process.env.APP_ORIGIN }, { name: 'osf_session', value: f.companyCookie.split('=')[1], url: process.env.APP_ORIGIN }]);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    let puts = 0, hold = null;
    page.on('request', r => { if (r.method() === 'PUT' && /\/api\/(company\/logo|student\/applications\/[^/]+\/file)$/.test(r.url())) puts++; });
    // Company portal.
    await page.goto(`${process.env.APP_ORIGIN}/dashboard/company`);
    const name = page.getByLabel('Company name', { exact: true });
    await expect(name).toBeVisible({ timeout: 25000 });
    await name.fill('UNSAVED_UPLOAD_COMPANY');
    const logoInput = page.locator('input[type=file][accept="image/png,image/jpeg,image/webp"]');
    const uploadButton = page.getByRole('button', { name: 'Upload logo', exact: true });
    // Existing client MIME/size checks keep their message and send nothing.
    await logoInput.setInputFiles({ name: 'logo.gif', mimeType: 'image/gif', buffer: png });
    await uploadButton.click();
    await expect(page.getByText('Choose PNG, JPEG or WebP up to 2 MB.')).toBeVisible();
    assert.equal(puts, 0);
    // Offline: zero requests and the offline message.
    await logoInput.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
    await ctx.setOffline(true);
    await uploadButton.click();
    await expect(page.getByText(/You are offline/).first()).toBeVisible();
    assert.equal(puts, 0, 'offline company upload sent a request');
    await ctx.setOffline(false);
    await page.evaluate(async () => (await import('/src/ui/states/http.js')).retryConnection());
    // Double click: exactly one request.
    await page.route('**/api/company/logo', async route => { if (route.request().method() !== 'PUT') return route.continue(); await new Promise(r => setTimeout(r, 400)); await route.continue(); });
    await uploadButton.evaluate(b => { b.click(); b.click(); });
    await expect(page.getByText('Logo updated.')).toBeVisible();
    assert.equal(puts, 1, 'double click sent more than one upload');
    await page.unroute('**/api/company/logo');
    // Stalled upload: slow notice, then Cancel returns a clean, usable control.
    await logoInput.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
    await page.route('**/api/company/logo', route => { if (route.request().method() !== 'PUT') return route.continue(); hold = route; });
    await uploadButton.click();
    await expect(page.getByText('Still uploading… large files can take a while.')).toBeVisible({ timeout: 12000 });
    await page.getByRole('button', { name: 'Cancel upload', exact: true }).click();
    await expect(page.getByText('Upload cancelled.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel upload', exact: true })).toHaveCount(0);
    await expect(uploadButton).toBeEnabled();
    await hold?.abort().catch(() => {});
    await page.unroute('**/api/company/logo');
    // Session expiry during upload: recovery dialog, typed form kept, and no replay after sign-in.
    await mongo.db.collection('sessions').deleteMany({ user_id: f.user });
    const before = puts;
    await uploadButton.click();
    const dialog = page.getByRole('dialog', { name: 'Your session ended', exact: true });
    await expect(dialog).toBeVisible();
    assert.equal(puts, before + 1);
    await dialog.getByLabel('OSF User ID', { exact: true }).fill(`OSF-${f.user}`);
    await dialog.getByLabel('Password', { exact: true }).fill(password);
    await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(name).toHaveValue('UNSAVED_UPLOAD_COMPANY');
    await page.waitForTimeout(1500);
    assert.equal(puts, before + 1, 'upload was replayed after sign-in');
    // Student portal: offline refusal, progress on a large real upload, double click and cancel.
    puts = 0;
    await page.goto(`${process.env.APP_ORIGIN}/student/applications/${f.application}`);
    const fileInput = page.locator('.sp-upload-row input[type=file]');
    await expect(fileInput).toBeVisible({ timeout: 25000 });
    const studentUpload = page.getByRole('button', { name: 'Upload file', exact: true });
    await fileInput.setInputFiles({ name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.alloc(11 * 1024 * 1024, 97) });
    await studentUpload.click();
    await expect(page.getByText('Files must be 10 MB or smaller.')).toBeVisible();
    const large = { name: 'work.txt', mimeType: 'text/plain', buffer: Buffer.alloc(9 * 1024 * 1024, 97) };
    await fileInput.setInputFiles(large);
    await ctx.setOffline(true);
    await studentUpload.click();
    await expect(page.getByText(/You are offline/).first()).toBeVisible();
    assert.equal(puts, 0, 'offline student upload sent a request');
    await ctx.setOffline(false);
    await page.evaluate(async () => (await import('/src/ui/states/http.js')).retryConnection());
    await page.evaluate(() => { window.__progress = []; const send = XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.send = function (b) { this.upload.addEventListener('progress', e => window.__progress.push(e.lengthComputable ? e.loaded / e.total : -1)); return send.call(this, b); }; });
    await studentUpload.evaluate(b => { b.click(); b.click(); });
    await expect(page.getByText('File uploaded and ready to include in your submission.')).toBeVisible({ timeout: 30000 });
    assert.equal(puts, 1, 'double click sent more than one student upload');
    const progress = await page.evaluate(() => window.__progress);
    assert.ok(progress.length > 0 && progress.at(-1) === 1, `progress events ${JSON.stringify(progress)}`);
    await fileInput.setInputFiles(large);
    await page.route('**/api/student/applications/*/file', route => { if (route.request().method() !== 'PUT') return route.continue(); hold = route; });
    await studentUpload.click();
    await expect(page.getByText('Still uploading… large files can take a while.')).toBeVisible({ timeout: 12000 });
    await page.getByRole('button', { name: 'Cancel upload', exact: true }).click();
    await expect(page.getByText('Upload cancelled.')).toBeVisible();
    await expect(studentUpload).toBeEnabled();
    await hold?.abort().catch(() => {});
    await page.unroute('**/api/student/applications/*/file');
    // Wrong format for this challenge is still rejected by the server with its message.
    await fileInput.setInputFiles({ name: 'work.png', mimeType: 'image/png', buffer: png });
    await studentUpload.click();
    await expect(page.getByText('This file format is not allowed for this challenge.')).toBeVisible();
    console.log('PASS issue 08: offline zero requests, MIME/size messages, double click single request, stalled cancel, 401 recovery without replay, progress (company + student)');
  }
  await ctx.close();
} catch (error) {
  if (activePage && !activePage.isClosed()) {
    console.error('FAILURE PAGE', activePage.url(), (await activePage.locator('body').innerText().catch(() => '')).slice(0, 4000));
  }
  throw error;
} finally {
  await browser?.close(); await web?.close(); await admin?.close();
  if (api) { api.closeAllConnections(); await new Promise(r => api.close(r)); }
  await backend?.closeDatabase(); await mongo.drop();
}
