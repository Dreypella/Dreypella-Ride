const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Vendor Workspace', () => {
  test('vendor dashboard links to existing product, order, wallet and profile pages', async ({ page, request }) => {
    await page.route('**/vendor-dashboard.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    await page.goto('./vendor-dashboard.html', { waitUntil: 'domcontentloaded' });
    for (const path of ['vendor-products.html', 'vendor-orders.html', 'vendor-wallet.html', 'vendor-profile.html']) {
      const link = page.locator('a[href="' + path + '"]').first();
      await expect(link).toBeAttached();
      const response = await request.get('./' + path, { failOnStatusCode: false });
      expect(response.status(), path + ' should exist').toBeLessThan(400);
    }
    await expect(page.locator('a[href="vendor-upload.html"]')).toHaveCount(0);
  });

  test('vendor product manager exposes its add-product workflow', async ({ page }) => {
    await page.route('**/vendor-products.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    await page.goto('./vendor-products.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'My Products' })).toBeVisible();
    await expect(page.locator('#addProductButton')).toBeVisible();
    await expect(page.locator('#productForm')).toBeAttached();
  });

  test('vendor store settings exposes only store profile fields', async ({ page }) => {
    await page.route('**/vendor-profile.js', route => route.abort());
    await page.goto('./vendor-profile.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Store Settings' })).toBeVisible();
    for (const id of ['storeName', 'businessName', 'category', 'phone', 'email', 'address', 'description']) {
      await expect(page.locator('#' + id)).toBeAttached();
    }
    await expect(page.locator('#saveProfile')).toBeAttached();
    await expect(page.locator('body')).toContainText('Payout and bank details are not managed on this page');
  });

  test('admin settlement page clearly distinguishes recording from paying', async ({ page }) => {
    await page.route('**/admin-vendor-settlements.js', route => route.abort());
    const response = await page.goto('./admin-vendor-settlements.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { name: 'Vendor Settlements' })).toBeVisible();
    await expect(page.locator('.notice')).toContainText('It does not send money or initiate a bank payment');
    await expect(page.locator('#settlementRows')).toBeAttached();
  });
});
