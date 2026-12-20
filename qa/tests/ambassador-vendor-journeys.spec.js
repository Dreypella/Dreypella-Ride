const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Ambassador and vendor journeys', () => {
  test('ambassador dashboard route now exists and exposes referral workspace', async ({ page, request }) => {
    const response = await request.get('./ambassador-dashboard.html', { failOnStatusCode: false });
    expect(response.status()).toBeLessThan(400);

    await page.route('**/firebase-*.js', route => route.abort());
    await page.route('**/firebase-config.js', route => route.abort());
    await page.route('**/ambassador-dashboard.js', route => route.abort());
    await page.goto('./ambassador-dashboard.html', { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { name: 'Grow your network with Dreypella.' })).toBeVisible();
    await expect(page.locator('#referralLink')).toBeAttached();
    await expect(page.locator('#referralRows')).toBeAttached();
    await expect(page.locator('#totalReferrals')).toBeAttached();
  });

  test('earn page sends ambassadors and vendors to the correct registration role', async ({ page }) => {
    await page.goto('./earn.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('a[href="register.html?role=AMBASSADOR"]')).toContainText('Become an ambassador');
    await expect(page.locator('a[href="register.html?role=VENDOR"]')).toContainText('Join the network');
    for (const role of ['WALKER', 'RIDER', 'DRIVER']) {
      await expect(page.locator('a[href="register.html?role=' + role + '"]')).toHaveCount(1);
    }
    await expect(page.locator('a[href="contact.html"]').filter({ hasText: 'Contact Dreypella' })).toHaveCount(3);
  });

  test('admin workspace includes vendor review and ambassador oversight sections', async ({ page, request }) => {
    const response = await request.get('./admin.html', { failOnStatusCode: false });
    expect(response.status()).toBeLessThan(400);

    await page.route('**/firebase-*.js', route => route.abort());
    await page.route('**/firebase-config.js', route => route.abort());
    await page.route('**/admin.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    await page.goto('./admin.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#vendorsTable')).toBeAttached();
    await expect(page.locator('#ambassadorsTable')).toBeAttached();
    await expect(page.locator('[data-section="ambassadors"]')).toContainText('Ambassadors');
    await expect(page.locator('a[href="admin-commerce.html"]')).toContainText('Orders & Commerce');
    await expect(page.locator('a[href="admin-wallet.html"]')).toContainText('Wallet Management');
  });

  test('vendor review actions are wired to the Admin workspace', async ({ request }) => {
    const response = await request.get('./admin.js');
    expect(response.ok()).toBeTruthy();
    const source = await response.text();
    expect(source).toContain('data-vendor-action="approve"');
    expect(source).toContain('data-vendor-action="reject"');
    expect(source).toContain('httpsCallable("updateMarketplaceVendorStatus")');
    expect(source).toContain('await updateVendorStatus({');
    expect(source).not.toContain('applicationStatus: nextStatus');
    expect(source).not.toContain('reviewedBy: currentAdmin.uid');
  });

  test('vendor workspace enforces role and approval before operational access', async ({ request }) => {
    for (const path of ['vendor-dashboard.js', 'vendor-products.js', 'vendor-orders.js', 'vendor-wallet.js']) {
      const response = await request.get('./' + path);
      expect(response.ok(), path + ' should load').toBeTruthy();
      const source = await response.text();
      expect(source).toContain('role');
      expect(source).toContain('APPROVED');
    }
  });

  test('registration script accepts referral links and preselected partner roles', async ({ request }) => {
    const response = await request.get('./register.js');
    expect(response.ok()).toBeTruthy();
    const source = await response.text();
    expect(source).toContain('registrationParams.get("ref")');
    expect(source).toContain('registrationParams.get("role")');
  });

  test('login role redirects point to implemented ambassador and support pages', async ({ page, request }) => {
    for (const path of ['ambassador-dashboard.html', 'support.html', 'vendor-dashboard.html']) {
      const response = await request.get('./' + path, { failOnStatusCode: false });
      expect(response.status(), path + ' should not return 404').toBeLessThan(400);
    }
  });
});
