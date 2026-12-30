const { test, expect } = require('@playwright/test');

async function mockFirebase(page, authenticated = true) {
  await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({
    status: 200, contentType: 'application/javascript', body: ''
  }));
  await page.route('**/firebase-config.js', route => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: `window.firebase = {
      apps: [{}],
      auth: () => ({
        currentUser: ${authenticated ? '{ uid: "customer-1", emailVerified: true }' : 'null'},
        onAuthStateChanged: callback => callback(${authenticated ? '{ uid: "customer-1", emailVerified: true }' : 'null'}),
        signOut: async () => {}
      }),
      firestore: () => ({
        collection: () => ({
          where: () => ({
            onSnapshot: callback => callback({
              forEach: visit => [
                { id: "product-1", data: () => ({ status: "APPROVED", name: "Test Sneakers", description: "Comfortable shoes", category: "SHOES", vendorPrice: 10000, vendorId: "vendor-1", vendorName: "Test Vendor", createdAt: { toMillis: () => 2 } }) },
                { id: "product-2", data: () => ({ status: "APPROVED", name: "Test Rice", description: "Food item", category: "FOOD", vendorPrice: 5000, vendorId: "vendor-2", vendorName: "Food Vendor", createdAt: { toMillis: () => 1 } }) }
              ].forEach(visit)
            }, () => {})
          })
        })
      })
    };`
  }));
}

test.describe('Homepage navigation and authentication', () => {
  test('mobile homepage menu opens, closes on navigation and supports Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockFirebase(page, true);
    await page.goto('./index.html', { waitUntil: 'domcontentloaded' });
    const toggle = page.locator('#menuToggle');
    const nav = page.locator('#mainNav');
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(nav).toHaveClass(/active/);
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await page.locator('#mainNav a[href="marketplace.html"]').click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('homepage redirects signed-out visitors to login', async ({ page }) => {
    await mockFirebase(page, false);
    await page.goto('./index.html', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/login\.html\?returnUrl=/);
  });
});

test.describe('Marketplace authentication and controls', () => {
  test('Marketplace redirects signed-out visitors to login', async ({ page }) => {
    await mockFirebase(page, false);
    await page.goto('./marketplace.html', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/login\.html\?returnUrl=/);
  });

  test('search, category, sort, cart and checkout controls respond', async ({ page }) => {
    await mockFirebase(page, true);
    await page.goto('./marketplace.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.product-card')).toHaveCount(2);

    await page.locator('#searchInput').fill('sneakers');
    await page.locator('#searchInput').press('Enter');
    await expect(page.locator('.product-card')).toHaveCount(1);
    await expect(page.locator('.product-name')).toContainText('Test Sneakers');

    await page.locator('#searchInput').fill('');
    await page.locator('#categoryList button[data-category="FOOD"]').click();
    await expect(page.locator('.product-card')).toHaveCount(1);
    await expect(page.locator('.product-name')).toContainText('Test Rice');

    await page.locator('#categoryList button[data-category="ALL"]').click();
    await page.locator('#sortProducts').selectOption('priceLow');
    await expect(page.locator('.product-card').first()).toContainText('Test Rice');

    await page.locator('.add-cart').first().click();
    await expect(page.locator('#cartCount')).toHaveText('1');
    await expect(page.locator('#cartPanel')).not.toHaveClass(/hidden/);
    await page.locator('#closeCart').click();
    await expect(page.locator('#cartPanel')).toHaveClass(/hidden/);

    await page.locator('#cartButton').click();
    await page.locator('#checkoutButton').click();
    await expect(page).toHaveURL(/customer-checkout\.html$/);
  });
});
