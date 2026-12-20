const { test, expect } = require("@playwright/test");

const PASSWORD = "DreypellaE2E!2026";

async function loginAs(page, email, expectedPage) {
    await page.addInitScript(() => {
        localStorage.setItem("dreypella-use-firebase-emulators", "true");
    });
    await page.route(/cloudfunctions\\.net/, route => route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "POST, OPTIONS",
            "access-control-allow-headers": "content-type, authorization, x-firebase-appcheck"
        },
        body: JSON.stringify({ result: { success: true, transactions: [], orders: [], data: [] } })
    }));
    page.on("dialog", dialog => dialog.accept());
    await page.goto("./login.html", { waitUntil: "domcontentloaded" });
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#loginButton").click();
    await expect(page).toHaveURL(new RegExp(expectedPage.replace(".", "\\.")), { timeout: 15000 });
}

test.describe("Authenticated role workspaces and access boundaries", () => {
    test("Customer authenticates into the customer workspace and is denied Admin access", async ({ page }) => {
        await loginAs(page, "qa.customer@dreypella.test", "customer-dashboard.html");
        await page.goto("./admin.html", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/login\.html/, { timeout: 15000 });
    });

    test("Vendor authenticates into the vendor workspace and is denied Admin access", async ({ page }) => {
        await loginAs(page, "qa.vendor@dreypella.test", "vendor-dashboard.html");
        await page.goto("./admin.html", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/login\.html/, { timeout: 15000 });
    });

    test("Ambassador authenticates into the Community Ambassador workspace and is denied Admin access", async ({ page }) => {
        await loginAs(page, "qa.ambassador@dreypella.test", "ambassador-dashboard.html");
        await page.goto("./admin.html", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/login\.html/, { timeout: 15000 });
    });

    test("Admin authenticates into the Admin workspace and can open delivery operations", async ({ page }) => {
        await loginAs(page, "qa.admin@dreypella.test", "admin.html");
        await expect(page.locator("body")).toBeVisible();
        await page.goto("./admin-marketplace.html", { waitUntil: "domcontentloaded" });
        await page.locator('[data-section="delivery"]').click();
        await expect(page.locator("#deliverySection")).toBeVisible();
        await expect(page.locator("#deliveryQuoteList")).toBeVisible();
    });

    test("Delivery partner authenticates into the delivery workspace and sees Marketplace dispatch", async ({ page }) => {
        await loginAs(page, "qa.partner@dreypella.test", "partner-deliveries.html");
        await expect(page.locator("body")).toBeVisible();
        await expect(page.locator("#marketplaceDeliveryList")).toBeVisible();
    });

    test("Customer cannot enter Vendor workspace", async ({ page }) => {
        await loginAs(page, "qa.customer@dreypella.test", "customer-dashboard.html");
        await page.goto("./vendor-dashboard.html", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/customer-dashboard\.html/, { timeout: 15000 });
    });

    test("Vendor cannot enter Ambassador workspace", async ({ page }) => {
        await loginAs(page, "qa.vendor@dreypella.test", "vendor-dashboard.html");
        await page.goto("./ambassador-dashboard.html", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/customer-dashboard\.html/, { timeout: 15000 });
    });

    test("Ambassador cannot enter Vendor workspace", async ({ page }) => {
        await loginAs(page, "qa.ambassador@dreypella.test", "ambassador-dashboard.html");
        await page.goto("./vendor-dashboard.html", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/customer-dashboard\.html/, { timeout: 15000 });
    });
    test("Customer can open wallet funding workspace", async ({ page }) => {
        await loginAs(page, "qa.customer@dreypella.test", "customer-dashboard.html");
        await page.goto("./customer-wallet.html", { waitUntil: "domcontentloaded" });
        await expect(page.locator("#fundWalletButton")).toBeVisible();
        await expect(page.locator("#fundWalletForm")).toBeAttached();
    });

    test("Vendor can open earnings and verified bank payout workspace", async ({ page }) => {
        await loginAs(page, "qa.vendor@dreypella.test", "vendor-dashboard.html");
        await page.goto("./vendor-wallet.html", { waitUntil: "domcontentloaded" });
        await expect(page.locator("#vendorBankCode")).toBeAttached();
        await expect(page.locator("#verifyVendorBankButton")).toBeVisible();
        await expect(page.locator("#earningsRows")).toBeAttached();
    });

    test("Ambassador can open referral workspace", async ({ page }) => {
        await loginAs(page, "qa.ambassador@dreypella.test", "ambassador-dashboard.html");
        await page.goto("./ambassador-dashboard.html", { waitUntil: "domcontentloaded" });
        await expect(page.locator("#referralRows")).toBeAttached();
        await expect(page.locator("#totalReferrals")).toBeAttached();
    });

    test("Admin can open vendor payout request and settlement queue", async ({ page }) => {
        await loginAs(page, "qa.admin@dreypella.test", "admin.html");
        await page.goto("./admin-vendor-settlements.html", { waitUntil: "domcontentloaded" });
        await expect(page.locator("#payoutRequestRows")).toBeAttached();
        await expect(page.locator("#settlementRows")).toBeAttached();
    });

});
