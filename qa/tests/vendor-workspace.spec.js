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
    await expect(page.locator('#vendorStoreQr')).toHaveCount(0);
  });

  test('vendor product manager exposes its add-product workflow', async ({ page }) => {
    await page.route('**/vendor-products.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    await page.goto('./vendor-products.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'My Products' })).toBeVisible();
    await expect(page.locator('#addProductButton')).toBeVisible();
    await expect(page.locator('#productForm')).toBeAttached();
  });

  test('vendor product upload supports camera or gallery images instead of URL entry', async ({ page }) => {
    await page.route('**/vendor-products.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    await page.goto('./vendor-products.html', { waitUntil: 'domcontentloaded' });
    const cameraPicker = page.locator('#productImageCamera');
    const galleryPicker = page.locator('#productImageUpload');
    await expect(cameraPicker).toHaveAttribute('type', 'file');
    await expect(cameraPicker).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    await expect(cameraPicker).toHaveAttribute('capture', 'environment');
    await expect(galleryPicker).toHaveAttribute('type', 'file');
    await expect(galleryPicker).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    await expect(page.locator('#productImagePreview')).toBeAttached();
    await expect(page.locator('input[type="url"]#productImage')).toHaveCount(0);
    await expect(page.locator('script[src*="firebase-storage-compat.js"]')).toHaveCount(1);
    const source = await page.request.get('./vendor-products.js');
    const sourceText = await source.text();
    expect(sourceText).toContain('storage.ref().child(');
    expect(sourceText).toContain('vendor-products/');
    expect(sourceText).toContain('5 * 1024 * 1024');
  });

  test('Vendor Wallet includes a responsive menu and clear earnings totals', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({
      status: 200, contentType: 'application/javascript', body: ''
    }));
    await page.route('**/firebase-config.js', route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `window.firebase = {
        auth: () => ({ onAuthStateChanged: () => {}, signOut: async () => {} }),
        firestore: () => ({}),
        functions: () => ({ httpsCallable: () => async () => ({ data: { success: true } }) })
      };`
    }));
    await page.goto('./vendor-wallet.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#walletMenuButton')).toBeVisible();
    await expect(page.locator('#vendorWalletNav a[href="vendor-products.html"]')).toBeAttached();
    await expect(page.locator('#vendorWalletNav a[href="vendor-orders.html"]')).toBeAttached();
    await expect(page.locator('#completedRecordCount')).toBeAttached();
    await expect(page.locator('#vendorBankCode')).toBeAttached();
    await expect(page.locator('#vendorAccountNumber')).toBeAttached();
    await expect(page.locator('#verifyVendorBankButton')).toBeAttached();
    await expect(page.locator('#earningsRows')).toBeAttached();
    await page.locator('#walletMenuButton').click();
    await expect(page.locator('#walletMenuButton')).toHaveAttribute('aria-expanded', 'true');
  });

  test('vendor store settings exposes only store profile fields', async ({ page }) => {
    await page.route('**/vendor-profile.js', route => route.abort());
    await page.goto('./vendor-profile.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Store Settings' })).toBeVisible();
    for (const id of ['storeName', 'businessName', 'category', 'phone', 'email', 'address', 'description']) {
      await expect(page.locator('#' + id)).toBeAttached();
    }
    await expect(page.locator('#saveProfile')).toBeAttached();
    for (const id of ['vendorStoreQr', 'vendorStorePublicLink', 'copyVendorStoreLink', 'shareVendorStoreLink', 'downloadVendorStoreQr', 'printVendorStoreQr']) {
      await expect(page.locator('#' + id)).toBeAttached();
    }
    await expect(page.locator('script[src*="qrcodejs"]')).toHaveCount(1);
    await expect(page.locator('script[src*="firebase-functions-compat.js"]')).toHaveCount(1);
    await expect(page.locator('body')).toContainText('Payout and bank details are not managed on this page');
    const source = await page.request.get('./vendor-profile.js');
    const sourceText = await source.text();
    expect(sourceText).toContain('httpsCallable("publishVendorStore")');
    expect(sourceText).toContain('navigator.share');
    expect(sourceText).toContain('dreypella-store-qr-');
    expect(sourceText).toContain('printWindow.document.write');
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
