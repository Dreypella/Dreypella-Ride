const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Homepage', () => {
  test('homepage loads successfully', async ({ page }) => {
    const response = await page.goto('./', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.locator('body')).toBeVisible();
  });

  test('homepage has a meaningful title', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    expect((await page.title()).trim().length).toBeGreaterThan(0);
  });

  test('main navigation is present', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    const nav = page.locator('nav.main-nav');
    if (page.viewportSize().width <= 768) {
      const menuToggle = page.locator('#menuToggle');
      await expect(menuToggle).toBeVisible();
      await menuToggle.click();
      await expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
    }
    await expect(nav).toBeVisible();
    for (const label of ['Home', 'Marketplace', 'Login', 'Create account']) {
      await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
    }
  });

  test('login and registration controls are present', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    if (page.viewportSize().width <= 768) {
      const menuToggle = page.locator('#menuToggle');
      await expect(menuToggle).toBeVisible();
      await menuToggle.click();
      await expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
    }
    await expect(page.getByRole('link', { name: 'Login', exact: true }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Create account', exact: true }).first()).toBeVisible();
  });

  test('important homepage sections are present', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.hero h1')).toContainText('Move. Deliver.');
    await expect(page.locator('.hero h1')).toContainText('Shop. Earn.');
    for (const label of ['Ride', 'Delivery', 'Marketplace', 'Earn']) {
      await expect(page.locator('a.service-card').getByRole('heading', { name: label, exact: true })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: 'What would you like to do?' })).toBeVisible();
    await expect(page.locator('.hero-card')).toHaveCount(0);
    await expect(page.locator('.hero-secondary')).toHaveCount(0);
    await expect(page.locator('.final-cta')).toHaveCount(0);
  });
});
