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

  test('featured marketplace slideshow supports previous/next controls and manual swipes', async ({ page }) => {
    await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({
      status: 200, contentType: 'application/javascript', body: ''
    }));
    await page.route('**/firebase-config.js', route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        const demoProducts = [
          { id: 'slide-one', data: () => ({ status: 'APPROVED', marketplaceSlideEnabled: true, name: 'Featured Food', category: 'FOOD', vendorPrice: 1200, stockQuantity: 5 }) },
          { id: 'slide-two', data: () => ({ status: 'APPROVED', marketplaceSlideEnabled: true, name: 'Featured Shoes', category: 'SHOES', vendorPrice: 4500, stockQuantity: 3 }) },
          { id: 'not-approved', data: () => ({ status: 'PENDING', marketplaceSlideEnabled: true, name: 'Unapproved item' }) },
          { id: 'not-featured', data: () => ({ status: 'APPROVED', marketplaceSlideEnabled: false, name: 'Hidden item' }) },
          { id: 'expired-offer', data: () => ({ status: 'APPROVED', marketplaceSlideEnabled: true, name: 'Expired offer', offerEndsAt: '2020-01-01T00:00:00Z' }) },
          { id: 'default-approved', data: () => ({ status: 'APPROVED', name: 'Default approved product', category: 'BOOKS', vendorPrice: 800, stockQuantity: 4 }) }
        ];
        window.firebase = {
          auth: () => ({ currentUser: null, onAuthStateChanged: () => {} }),
          firestore: () => ({
            collection: () => ({
              where: () => ({
                onSnapshot: callback => callback({
                  forEach: visit => demoProducts.forEach(visit)
                })
              })
            })
          })
        };
      `
    }));

    await page.goto('./marketplace.html', { waitUntil: 'domcontentloaded' });
    const showcase = page.locator('#marketplaceShowcase');
    await expect(showcase).toBeVisible();
    await expect(showcase.locator('.marketplace-slide-link')).toHaveCount(2);
    await expect(showcase).toHaveAttribute('data-active-product-id', 'slide-one');

    await page.locator('#marketplaceSlideNext').click();
    await expect(showcase).toHaveAttribute('data-active-product-id', 'slide-two');

    await page.locator('#marketplaceSlidePrevious').click();
    await expect(showcase).toHaveAttribute('data-active-product-id', 'slide-one');

    const viewport = page.locator('#marketplaceShowcaseViewport');
    await viewport.dispatchEvent('pointerdown', { clientX: 240, clientY: 120, pointerId: 1, pointerType: 'touch' });
    await viewport.dispatchEvent('pointerup', { clientX: 120, clientY: 120, pointerId: 1, pointerType: 'touch' });
    await expect(showcase).toHaveAttribute('data-active-product-id', 'slide-two');
  });

  test('slideshow excludes approved products unless explicitly selected by Admin', async ({ page }) => {
    await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({
      status: 200, contentType: 'application/javascript', body: ''
    }));
    await page.route('**/firebase-config.js', route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        const demoProducts = [
          { id: 'featured', data: () => ({ status: 'APPROVED', marketplaceSlideEnabled: true, name: 'Featured', stockQuantity: 2 }) },
          { id: 'not-selected', data: () => ({ status: 'APPROVED', name: 'Not selected', stockQuantity: 2 }) }
        ];
        window.firebase = {
          auth: () => ({ currentUser: null, onAuthStateChanged: () => {} }),
          firestore: () => ({ collection: () => ({ where: () => ({ onSnapshot: callback => callback({ forEach: visit => demoProducts.forEach(visit) }) }) }) })
        };
      `
    }));
    await page.goto('./marketplace.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#marketplaceShowcase')).toBeVisible();
    await expect(page.locator('.marketplace-slide-link')).toHaveCount(1);
    await expect(page.locator('.marketplace-slide-link')).toContainText('Featured');
    await expect(page.locator('.marketplace-slide-link')).not.toContainText('Not selected');
  });

  test('Admin Marketplace has a dedicated slideshow management tab', async ({ page }) => {
    await page.route('**/admin-marketplace.js', route => route.abort());
    await page.goto('./admin-marketplace.html', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.tab-button[data-section="slideshow"]')).toContainText('Slideshow');
    await expect(page.locator('#slideshowSection')).toContainText('Only products you explicitly feature');
    await expect(page.locator('#marketplaceSlideshowList')).toBeAttached();
  });

  test('checkout exposes wallet payment and delivery quotation after vendor confirmation', async ({ page, request }) => {
    await page.route('**/customer-checkout.js', route => route.abort());
    await page.route('**/auth-guard.js', route => route.abort());
    await page.route('**/app-shell.js', route => route.abort());
    const htmlResponse = await request.get('./customer-checkout.html');
    expect(htmlResponse.status()).toBeLessThan(400);
    const checkoutHtml = await htmlResponse.text();
    expect(checkoutHtml).toContain('Quoted after vendor confirmation');

    const response = await page.goto('./customer-checkout.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.locator('#checkoutForm')).toBeAttached();
    await expect(page.locator('input[name="paymentMethod"][value="WALLET"]')).toBeAttached();
    await expect(page.locator('#placeOrderButton')).toBeAttached();
    await expect(page.locator('#grandTotal')).toBeAttached();
    await expect(page.locator('#deliveryFee')).toBeAttached();
  });

  test('vendor earnings ledger explains pending settlement accurately', async ({ page }) => {
    await page.route('**/vendor-wallet.js', route => route.abort());
    const response = await page.goto('./vendor-wallet.html', { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response.status()).toBeLessThan(400);
    await expect(page.getByRole('heading', { name: 'Wallet & Earnings' })).toBeVisible();
    await expect(page.locator('#pendingAmount')).toBeAttached();
    await expect(page.locator('#earningsRows')).toBeAttached();
    await expect(page.locator('.settlement-note').first()).toContainText('Each payout request is reviewed by Dreypella');
    await expect(page.locator('#vendorBankCode')).toBeAttached();
    await expect(page.locator('#verifyVendorBankButton')).toBeAttached();
  });
});
