const { test, expect } = require('@playwright/test');

test.describe('Dreypella Ride — Delivery booking', () => {
  async function prepareDeliveryPage(page) {
    await page.route('https://www.gstatic.com/firebasejs/**', route => route.abort());
    await page.route('https://unpkg.com/leaflet/**', route => route.abort());
    await page.route('**/firebase-config.js', route => route.abort());
    await page.route('**/auth-guard.js*', route => route.abort());
    await page.route('**/delivery-firebase.js', route => route.abort());
    await page.route('**/location-service.js', route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        window.DreypellaLocation = {
          searchLocation: async query => [{
            lat: query.toLowerCase().includes('pickup') ? '7.8500' : '7.8600',
            lon: query.toLowerCase().includes('pickup') ? '3.9300' : '3.9400',
            display_name: query + ', Ogbomoso, Oyo, Nigeria',
            address: {
              state: 'Oyo',
              country: 'Nigeria',
              country_code: 'ng',
              city: 'Ogbomoso'
            }
          }],
          calculateRoute: async () => ({
            distanceKm: 2.5,
            durationMinutes: 8,
            geometry: []
          }),
          getCurrentLocation: async () => ({
            lat: 7.85,
            lon: 3.93,
            name: 'Current location, Ogbomoso',
            state: 'Oyo',
            country: 'Nigeria',
            countryCode: 'ng',
            city: 'Ogbomoso'
          })
        };
      `
    }));

    await page.addInitScript(() => {
      window.firebase = {
        apps: [{}],
        auth: () => ({
          currentUser: { uid: 'delivery-test-user', emailVerified: true },
          onAuthStateChanged: callback => callback({ uid: 'delivery-test-user', emailVerified: true })
        }),
        functions: () => ({
          httpsCallable: name => async () => ({
            data: name === 'calculateDeliveryQuote'
              ? { success: true, customerPrice: 500 }
              : { success: true }
          })
        })
      };
    });

    await page.goto('./delivery.html', { waitUntil: 'domcontentloaded' });
  }

  async function selectLocation(page, inputSelector, query) {
    await page.locator(inputSelector).fill(query);
    await expect(page.locator('.suggestion').first()).toBeVisible({ timeout: 5000 });
    await page.locator('.suggestion').first().click();
  }

  test('delivery quote survives into confirmation booking data', async ({ page }) => {
    await prepareDeliveryPage(page);

    await selectLocation(page, '#pickup', 'Pickup');
    await selectLocation(page, '.destination-input', 'Destination');
    await page.locator('.recipient-name').fill('Test Recipient');
    await page.locator('.recipient-phone').fill('08012345678');
    await page.locator('#packageCategory').selectOption('parcel');

    await page.locator('#calculateBtn').click();
    await expect(page.locator('#priceDisplay')).toContainText('500');
    await page.locator('.confirm-btn').click();

    await expect(page).toHaveURL(/delivery-confirmation\.html$/);
    const booking = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('dreypellaDeliveryBooking'))
    );
    expect(booking.customerPrice).toBe(500);
    expect(booking.distanceKm).toBe(2.5);
    expect(booking.durationMinutes).toBe(8);
    expect(booking.destinations).toHaveLength(1);
  });

  test('changing package details invalidates the previous delivery quote', async ({ page }) => {
    await prepareDeliveryPage(page);

    await selectLocation(page, '#pickup', 'Pickup');
    await selectLocation(page, '.destination-input', 'Destination');
    await page.locator('.recipient-name').fill('Test Recipient');
    await page.locator('.recipient-phone').fill('08012345678');
    await page.locator('#packageCategory').selectOption('parcel');

    await page.locator('#calculateBtn').click();
    await expect(page.locator('#priceDisplay')).toContainText('500');

    await page.locator('#packageSize').selectOption('medium');
    await page.locator('.confirm-btn').click();

    await expect(page.locator('#deliveryMessage')).toContainText(
      'Please calculate the delivery fee again.'
    );
    await expect(page).toHaveURL(/delivery\.html$/);
  });
});
