// Interaction and break checks, called by shots.mjs after the screenshots.
export default async function checks({ page, db, problems }) {
  const base = 'http://127.0.0.1:3011';
  const step = async (name, fn) => {
    try {
      await fn();
      console.log(`PASS ${name}`);
    } catch (error) {
      problems.push(`FAIL ${name}: ${error.message.split('\n')[0]}`);
    }
  };
  const must = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  const go = async (path) => {
    await page.goto(base + path);
    await page.waitForLoadState('networkidle');
  };
  const dialog = page.getByRole('dialog');
  await page.setViewportSize({ width: 1440, height: 900 });

  await step('avatar menu opens and closes with Escape', async () => {
    await go('/admin');
    await page.getByLabel(/Account menu/).click();
    must(await page.getByText('Role: Admin').isVisible(), 'menu hidden');
    await page.keyboard.press('Escape');
    must(await page.getByText('Role: Admin').isHidden(), 'menu still open');
  });
  await step('bell opens notifications', async () => {
    await page.getByRole('button', { name: /Notifications, \d+ unread/ }).click();
    await page.waitForURL('**/admin/notifications');
  });
  await step('invalid date range is reported', async () => {
    await go('/admin');
    await page.getByLabel('From', { exact: true }).fill('2026-12-05');
    await page.getByLabel('To', { exact: true }).fill('2026-12-01');
    must(await page.getByRole('alert').isVisible(), 'no warning');
  });
  await step('tabs and search filter companies', async () => {
    await go('/admin/companies');
    await page.getByRole('button', { name: /^Approved/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1);
    await page.getByRole('button', { name: /^All/ }).click();
    await page.getByLabel('Search company name or email').fill('zzzz-no-match');
    await page.getByText('No companies match this view').waitFor();
  });
  await step('student drawer, then cancel a confirm dialog', async () => {
    await go('/admin/students');
    await page.getByRole('button', { name: 'View' }).first().click();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Suspend' }).first().dblclick();
    must((await dialog.count()) === 1, 'double click opened more than one dialog');
    await page.keyboard.press('Escape');
    must((await dialog.count()) === 0, 'dialog still open');
  });
  await step('challenge table toggle', async () => {
    await go('/admin/challenges');
    await page.getByRole('button', { name: 'Table' }).click();
    must(await page.getByRole('table').isVisible(), 'no table');
    must(await page.getByText('Company …issing').isVisible(), 'no name fallback');
  });
  await step('audit severity filter', async () => {
    await go('/admin/audit');
    await page.getByRole('button', { name: /^Critical/ }).click();
    must((await page.locator('li.ap-rail').count()) === 2, 'expected 2 critical');
    must((await page.locator('li.ap-rail.ap-critical').count()) === 2, 'wrong colour');
  });
  await step('revoke asks for confirmation', async () => {
    await go('/admin/settings');
    await page.getByRole('button', { name: 'Revoke', exact: true }).first().click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  });
  await step('keyboard focus is visible', async () => {
    for (const path of ['/admin', '/admin/companies', '/admin/audit']) {
      await go(path);
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Tab');
        const ok = await page.evaluate(
          () => getComputedStyle(document.activeElement).outlineStyle !== 'none',
        );
        must(ok || i === 0, `${path}: no focus ring at tab ${i}`);
      }
    }
  });
  await step('mobile menu opens and closes', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await go('/admin');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.keyboard.press('Escape');
    must((await dialog.count()) === 0, 'menu still open');
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  await step('reduced motion turns animation off', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await go('/admin');
    const name = await page.evaluate(
      () => getComputedStyle(document.querySelector('.ap-content')).animationName,
    );
    must(name === 'none', name);
    await page.emulateMedia({ reducedMotion: null });
  });
  await step('text contrast of every severity pair is 4.5 or more', async () => {
    const pairs = [
      ['#14663a', '#e3f5ea'],
      ['#17507f', '#e4f0fa'],
      ['#7a5f00', '#fff8db'],
      ['#8a4b00', '#ffefd9'],
      ['#8f3410', '#fde6da'],
      ['#8e1d1d', '#fbe3e3'],
    ];
    const lum = (hex) =>
      [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    for (const [fg, bg] of pairs) {
      const ratio = (lum(bg) + 0.05) / (lum(fg) + 0.05);
      must(ratio >= 4.5, `${fg} on ${bg} = ${ratio.toFixed(2)}`);
    }
  });

  // Break tests. Errors below are provoked on purpose, so problem logging is reset afterwards.
  const before = problems.length;
  const failures = [];
  const breaks = async (name, fn) => {
    try {
      await fn();
      console.log(`PASS ${name}`);
    } catch (error) {
      failures.push(`FAIL ${name}: ${error.message.split('\n')[0]}`);
    }
  };
  await breaks('API error shows retry', async () => {
    await page.route('**/api/admin/students', (r) =>
      r.fulfill({ status: 500, json: { error: 'Server unavailable.' } }),
    );
    await go('/admin/students');
    await page.getByRole('button', { name: 'Try again' }).waitFor();
    await page.unroute('**/api/admin/students');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('table').waitFor();
  });
  await breaks('slow response shows a skeleton', async () => {
    await page.route('**/api/admin/audit-logs', async (r) => {
      await new Promise((done) => setTimeout(done, 1500));
      await r.continue().catch(() => {});
    });
    await page.goto(`${base}/admin/audit`);
    await page.locator('.ap-skeleton').first().waitFor();
    await page.unroute('**/api/admin/audit-logs');
  });
  await breaks('500 rows with missing fields stay inside 390px', async () => {
    await page.route('**/api/admin/students', (r) =>
      r.fulfill({
        json: {
          students: Array.from({ length: 500 }, (_, i) => ({
            _id: `x${i}`,
            email: i ? `person${i}@example.test` : `${'long'.repeat(40)}@example.test`,
          })),
        },
      }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await go('/admin/students');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    must(overflow <= 1, `overflow ${overflow}`);
    must((await page.locator('tbody tr').count()) === 20, 'not paged');
    await page.unroute('**/api/admin/students');
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  await breaks('expired session goes to sign-in', async () => {
    await go('/admin');
    await db.collection('admin_sessions').deleteMany({});
    await page
      .getByRole('navigation', { name: 'admin navigation' })
      .getByRole('link', { name: 'Students' })
      .click();
    await page.waitForURL('**/admin/login**');
  });
  problems.splice(before, problems.length - before, ...failures);
}
