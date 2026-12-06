// Interaction, lifecycle and break checks, called by shots.mjs.
export default async function checks({ page, db, problems, log }) {
  const base = 'http://127.0.0.1:3010';
  const failures = [];
  const step = async (name, fn) => {
    try {
      await fn();
      log(`PASS ${name}`);
    } catch (error) {
      failures.push(`FAIL ${name}: ${error.message.split('\n')[0]}`);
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

  await step('slash focuses search, arrows move rows, Enter opens, Esc closes drawer', async () => {
    await go('/dashboard/challenges');
    await page.locator('tbody tr[data-row]').first().waitFor();
    await page.keyboard.press('/');
    must(
      await page.getByLabel(/Search challenges/).evaluate((e) => e === document.activeElement),
      '/ did not focus search',
    );
    await page.locator('tbody tr[data-row]').first().focus();
    await page.keyboard.press('ArrowDown');
    must(
      await page
        .locator('tbody tr[data-row]')
        .nth(1)
        .evaluate((e) => e === document.activeElement),
      'arrow down',
    );
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    must((await dialog.count()) === 0, 'drawer still open');
    must(
      await page
        .locator('tbody tr[data-row]')
        .nth(1)
        .evaluate((e) => e === document.activeElement),
      'focus not restored',
    );
  });
  await step('filter, no-results state and Clear filters', async () => {
    await go('/dashboard/challenges');
    await page.getByLabel(/Search challenges/).fill('zzzz');
    await page.getByText('No challenges match these filters').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByText('7 of 7 challenges').waitFor();
  });
  await step('lifecycle: every state shows the right enabled and disabled actions', async () => {
    await go('/dashboard/challenges');
    const expected = {
      'Frontend build 1': ['Edit / extend deadline', 'Pause', 'Close', 'Archive'],
      'Frontend build 2': ['Edit / extend deadline', 'Publish', 'Archive'],
      'Frontend build 3': ['Edit / extend deadline', 'Resume', 'Close', 'Archive'],
      'Frontend build 4': ['Archive'],
      'Frontend build 5': [],
      'Frontend build 6': [],
    };
    const table = [];
    for (const [title, enabled] of Object.entries(expected)) {
      const row = page.locator('tbody tr', { hasText: title });
      await row.locator('summary').click();
      const items = await page
        .locator('.cp-actionsmenu[open] .cp-menu button')
        .evaluateAll((els) =>
          els
            .filter((e) => e.getClientRects().length)
            .map((e) => [
              e.querySelector('span').textContent,
              e.getAttribute('aria-disabled') !== 'true',
            ]),
        );
      const ok = items
        .filter(([, on]) => on)
        .map(([n]) => n)
        .filter((n) => n !== 'Preview' && n !== 'Announcement');
      must(JSON.stringify(ok) === JSON.stringify(enabled), `${title}: ${JSON.stringify(items)}`);
      table.push(`${title} | ${ok.join(', ') || 'none'}`);
      await page.keyboard.press('Escape');
      await page
        .locator('summary')
        .first()
        .evaluate(() => 0);
    }
    log(`LIFECYCLE\n${table.join('\n')}`);
  });
  await step('close is visible, disabled ones explain why', async () => {
    await go('/dashboard/challenges');
    const archived = page
      .locator('tbody tr', { hasText: 'Frontend build 5' })
      .getByRole('button', { name: 'Close', exact: true });
    must(
      (await archived.getAttribute('aria-disabled')) === 'true',
      'archived close should be disabled',
    );
    must(/read-only/.test(await archived.getAttribute('title')), 'no reason tooltip');
  });
  await step('close flow: cancel, then confirm', async () => {
    await go('/dashboard/challenges');
    const row = page.locator('tbody tr', { hasText: 'Frontend build 3' });
    await row.getByRole('button', { name: 'Close', exact: true }).click();
    must(
      /Students who applied are notified/.test(await dialog.innerText()),
      'dialog lacks consequence',
    );
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    must(
      (await db.collection('challenges').findOne({ _id: 'ch2' })).status === 'PAUSED',
      'cancel changed data',
    );
    await row.getByRole('button', { name: 'Close', exact: true }).dblclick();
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
    await page.getByText('Challenge closed.').waitFor();
    must(
      (await db.collection('challenges').findOne({ _id: 'ch2' })).status === 'CLOSED',
      'not closed',
    );
  });
  await step('admin-closed marker shows reason', async () => {
    await go('/dashboard/challenges');
    must(await page.getByText('Closed by admin').first().isVisible(), 'no marker');
    must(await page.getByText(/Policy review/).isVisible(), 'no reason');
  });
  await step('density and sidebar choices survive a reload', async () => {
    await go('/dashboard/challenges');
    await page.getByRole('button', { name: 'Compact' }).click();
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await page.reload();
    await page.waitForLoadState('networkidle');
    must(
      (await page.locator('.company-portal').getAttribute('data-density')) === 'compact',
      'density lost',
    );
    must((await page.locator('.company-portal.cp-rail').count()) === 1, 'rail lost');
    await page.getByRole('button', { name: 'Comfortable' }).click();
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
  });
  await step('reduced motion turns animation off', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await go('/dashboard/challenges');
    must(
      (await page.evaluate(
        () => getComputedStyle(document.querySelector('.cp-content')).animationName,
      )) === 'none',
      'still animating',
    );
    await page.emulateMedia({ reducedMotion: null });
  });
  await step('sidebar text contrast', async () => {
    const lum = (hex) =>
      [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
    for (const [fg, bg] of [
      ['#e8e7f5', '#1e1b40'],
      ['#ffffff', '#3d3a8f'],
      ['#b9b7de', '#1e1b40'],
      ['#ffffff', '#3d3a8f'],
    ]) {
      const hi = Math.max(lum(fg), lum(bg)),
        lo = Math.min(lum(fg), lum(bg));
      must((hi + 0.05) / (lo + 0.05) >= 4.5, `${fg} on ${bg}`);
    }
  });
  await step('API error shows retry', async () => {
    await page.route('**/api/company/challenges', (r) =>
      r.fulfill({ status: 500, json: { error: 'Server unavailable.' } }),
    );
    await go('/dashboard/challenges');
    await page.getByRole('button', { name: 'Try again' }).waitFor();
    await page.unroute('**/api/company/challenges');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.locator('tbody tr[data-row]').first().waitFor();
  });
  await step('300 challenges fit 390px with no sideways scroll', async () => {
    await page.route('**/api/company/challenges', (r) =>
      r.fulfill({
        json: {
          challenges: Array.from({ length: 300 }, (_, i) => ({
            id: `x${i}`,
            roleTitle: `Challenge ${i} ${'long '.repeat(i ? 0 : 24)}`,
            status: 'PUBLISHED',
            domain: 'Web',
            overallDeadline: new Date(Date.now() + 5e8).toISOString(),
            applicationClosesAt: new Date(Date.now() + 4e8).toISOString(),
          })),
        },
      }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await go('/dashboard/challenges');
    await page.locator('tbody tr[data-row]').first().waitFor();
    must(
      (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1,
      'overflow',
    );
    await page.unroute('**/api/company/challenges');
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  problems.push(...failures);
}
