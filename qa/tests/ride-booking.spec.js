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
});
