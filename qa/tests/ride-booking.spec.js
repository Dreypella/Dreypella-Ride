const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Ride Booking', () => {
  test('ride checkout provides online payment and cancellation controls', async ({ page }) => {
    await page.route('**/auth-guard.js', route => route.abort());
    const response = await page.goto('./checkout.html?bookingId=static-test', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.locator('#bookingSummary')).toBeAttached();
    await expect(page.locator('#continuePaymentButton')).toBeAttached();
    await expect(page.locator('#cancelRideBookingButton')).toBeAttached();
    for (const method of ['WALLET', 'PAYSTACK', 'PAY_ON_DEPARTURE']) {
      await expect(page.locator('input[name="paymentMethod"][value="' + method + '"]')).toBeAttached();
    }
  });

  test('driver workspace exposes assigned-trip and GPS controls', async ({ page }) => {
    await page.route('**/driver-dashboard.js', route => route.abort());
    const response = await page.goto('./driver-dashboard.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { name: 'Assigned Trips' })).toBeVisible();
    await expect(page.locator('#tripList')).toBeAttached();
    await expect(page.getByRole('link', { name: 'Delivery jobs' })).toBeVisible();
  });

  test('customer ride tracking page explains owner-only driver location', async ({ page }) => {
    await page.route('**/ride-tracking.js', route => route.abort());
    const response = await page.goto('./ride-tracking.html?bookingId=static-test', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { name: 'Live Ride Tracking' })).toBeVisible();
    await expect(page.locator('#trackingStatus')).toBeAttached();
    await expect(page.locator('#refreshTracking')).toBeAttached();
    await expect(page.locator('.intro')).toContainText('available only to the customer who owns this paid booking');
  });

  test('customer dashboard uses one shared mobile navigation system', async ({ page }) => {
    await page.route('**/customer-dashboard.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    const response = await page.goto('./customer-dashboard.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.locator('#appBottomNav')).toHaveCount(1);
    await expect(page.locator('nav.bottom-nav')).toHaveCount(0);
    for (const href of ['customer-dashboard.html', 'ride.html', 'delivery.html', 'customer-orders.html', 'customer-wallet.html']) {
      await expect(page.locator('#appBottomNav a[href="' + href + '"]')).toHaveCount(1);
    }
    await expect(page.locator('.side-nav a[href="marketplace.html"]')).toHaveCount(1);
    await expect(page.locator('.side-nav a[href="profile.html"]')).toHaveCount(1);
  });

  test('customer dashboard exposes a shareable referral code control', async ({ page }) => {
    await page.route('**/customer-dashboard.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    const response = await page.goto('./customer-dashboard.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { name: 'Share your Dreypella code' })).toBeVisible();
    await expect(page.locator('#myReferralCode')).toBeAttached();
    await expect(page.locator('#copyReferralCode')).toBeAttached();
  });
});
