const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Marketplace', () => {
  test('marketplace catalogue and cart controls load', async ({ page }) => {
    const response = await page.goto('./marketplace.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.locator('#searchInput')).toBeVisible();
    await expect(page.locator('#categoryList')).toBeVisible();
    await expect(page.locator('#productGrid')).toBeAttached();
    await expect(page.locator('#cartButton')).toBeVisible();
    await expect(page.locator('#checkoutButton')).toBeAttached();
  });

  test('checkout exposes the wallet payment and server-priced order summary', async ({ page }) => {
    await page.route('**/customer-checkout.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    const response = await page.goto('./customer-checkout.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.locator('#checkoutForm')).toBeAttached();
    await expect(page.locator('input[name="paymentMethod"][value="WALLET"]')).toBeAttached();
    await expect(page.locator('#placeOrderButton')).toBeAttached();
    await expect(page.locator('#grandTotal')).toBeAttached();
    await expect(page.locator('#deliveryFee')).toContainText('Not included');
  });

  test('vendor earnings ledger explains pending settlement accurately', async ({ page }) => {
    await page.route('**/vendor-wallet.js', route => route.abort());
    const response = await page.goto('./vendor-wallet.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { name: 'Wallet & Earnings' })).toBeVisible();
    await expect(page.locator('#pendingAmount')).toBeAttached();
    await expect(page.locator('#earningsRows')).toBeAttached();
    await expect(page.locator('.settlement-note')).toContainText('Bank transfers and vendor payout requests are not enabled yet');
  });
});
