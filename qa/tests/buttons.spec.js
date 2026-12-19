const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Homepage Actions', () => {
  test('homepage presents one clear primary journey without repeated hero or CTA sections', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { name: 'Move. Deliver. Shop. Earn.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Explore services' })).toHaveAttribute('href', '#services');
    await expect(page.getByRole('link', { name: 'Create an account' }).first()).toHaveAttribute('href', 'register.html');
    await expect(page.locator('.hero-secondary')).toHaveCount(0);
    await expect(page.locator('.final-cta')).toHaveCount(0);
    await expect(page.locator('.hero-card')).toHaveCount(0);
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
  test('category buttons filter the catalogue and remain usable on touch layouts', async ({ page }) => {
    await page.route('https://www.gstatic.com/firebasejs/**', route => route.fulfill({
      status: 200, contentType: 'application/javascript', body: ''
    }));
    await page.route('**/firebase-config.js', route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        const demoProducts = [
          { id: 'food-one', data: () => ({ status: 'APPROVED', name: 'Rice Meal', category: 'FOOD', vendorPrice: 1200, stockQuantity: 5 }) },
          { id: 'fashion-one', data: () => ({ status: 'APPROVED', name: 'T-Shirt', category: 'FASHION', vendorPrice: 2500, stockQuantity: 4 }) },
          { id: 'shoes-one', data: () => ({ status: 'APPROVED', name: 'Sneakers', category: 'SHOES', vendorPrice: 4500, stockQuantity: 2 }) }
        ];
        window.firebase = {
          auth: () => ({ currentUser: null }),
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
    const categories = page.locator('#categoryList button[data-category]');
    await expect(categories).toHaveCount(10);
    await expect(page.locator('#productGrid .product-card')).toHaveCount(3);

    const food = page.locator('#categoryList button[data-category="FOOD"]');
    await food.click();
    await expect(food).toHaveClass(/active/);
    await expect(food).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#productGrid .product-card')).toHaveCount(1);
    await expect(page.locator('#productGrid')).toContainText('Rice Meal');

    const fashion = page.locator('#categoryList button[data-category="FASHION"]');
    await fashion.click();
    await expect(page.locator('#productGrid .product-card')).toHaveCount(1);
    await expect(page.locator('#productGrid')).toContainText('T-Shirt');

    const all = page.locator('#categoryList button[data-category="ALL"]');
    await all.click();
    await expect(all).toHaveClass(/active/);
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await expect(food).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#productGrid .product-card')).toHaveCount(3);
  });
});
