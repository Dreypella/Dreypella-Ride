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
      { label: 'Ride', href: 'ride.html' },
      { label: 'Delivery', href: 'delivery.html' },
      { label: 'Marketplace', href: 'marketplace.html' },
      { label: 'Earn', href: 'earn.html' }
    ];

    for (const item of expected) {
      const card = page.locator('a.service-card').filter({ has: page.getByRole('heading', { name: item.label, exact: true }) });
      await expect(card).toBeVisible();
      await expect(card).toHaveAttribute('href', item.href);
    }
  });
});


test.describe('Marketplace category browsing', () => {
  test('category buttons respond and update the selected category', async ({ page }) => {
    await page.goto('./marketplace.html', { waitUntil: 'domcontentloaded' });
    const categories = page.locator('#categoryList button[data-category]');
    await expect(categories).toHaveCount(10);

    const food = page.locator('#categoryList button[data-category="FOOD"]');
    await food.click();
    await expect(food).toHaveClass(/active/);
    await expect(food).toHaveAttribute('aria-pressed', 'true');

    const all = page.locator('#categoryList button[data-category="ALL"]');
    await all.click();
    await expect(all).toHaveClass(/active/);
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await expect(food).toHaveAttribute('aria-pressed', 'false');
  });
});
