// Real UI/API checks using an isolated Mongo database; never touches development data.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
let backend, api, web, admin, browser;
const requested = process.argv.find(a => a.startsWith('--issue='))?.split('=')[1] || '01';
try {
  backend = await import('../../../server/index.js');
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
  await ctx.close();
} finally {
  await browser?.close(); await web?.close(); await admin?.close();
  if (api) { api.closeAllConnections(); await new Promise(r => api.close(r)); }
  await backend?.closeDatabase(); await mongo.drop();
}
