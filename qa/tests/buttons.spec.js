const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Homepage Actions', () => {
  test('primary account actions are visible and actionable', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });

    for (const label of ['Login to Get Started', 'Create an Account']) {
      const control = page.getByRole('link', { name: label }).first();
      await expect(control).toBeVisible();
      await expect(control).toHaveAttribute('href', /login|register/);
    }
  });

  test('service cards link to the correct account entry points', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });

    const expected = [
      { label: 'Ride', href: 'login.html' },
      { label: 'Delivery', href: 'login.html' },
      { label: 'Marketplace', href: 'login.html' },
      { label: 'Earn', href: 'register.html' }
    ];

    for (const item of expected) {
      const card = page.locator('a.service-card').filter({ has: page.getByRole('heading', { name: item.label, exact: true }) });
      await expect(card).toBeVisible();
      await expect(card).toHaveAttribute('href', item.href);
    }
  });
});
