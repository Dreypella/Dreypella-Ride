const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Navigation', () => {
  const pages = [
    { name: 'Home', path: './' },
    { name: 'Login', path: './login.html' },
    { name: 'Register', path: './register.html' },
    { name: 'Terms', path: './terms.html' },
    { name: 'Privacy', path: './privacy.html' },
    { name: 'Partner Agreement', path: './partner-agreement.html' },
  ];

  for (const item of pages) {
    test(`${item.name} page loads`, async ({ page }) => {
      const response = await page.goto(item.path, {
        waitUntil: 'domcontentloaded'
      });

      expect(response).not.toBeNull();
      expect(response.status()).toBeLessThan(400);
      await expect(page.locator('body')).toBeVisible();
    });
  }

  test('homepage service cards connect to their service pages', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });

    const destinations = await page.locator('a.service-card').evaluateAll(cards =>
      Object.fromEntries(cards.map(card => [
        (card.querySelector('h3')?.textContent || '').trim(),
        card.getAttribute('href')
      ]))
    );

    expect(destinations.Ride).toBe('ride.html');
    expect(destinations.Delivery).toBe('delivery.html');
    expect(destinations.Marketplace).toBe('marketplace.html');
    expect(destinations.Earn).toBe('earn.html');
  });

  test('homepage navigation links have destinations', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' });

    const links = await page.locator('a').evaluateAll(anchors =>
      anchors.map(a => ({
        text: (a.textContent || '').trim(),
        href: a.getAttribute('href')
      }))
    );

    const importantLinks = links.filter(link =>
      [
        'Home',
        'Login',
        'Register'
      ].includes(link.text)
    );

    expect(importantLinks.length).toBeGreaterThan(0);

    for (const link of importantLinks) {
      expect(link.href).not.toBeNull();
      expect(link.href.trim()).not.toBe('');
    }
  });
});
