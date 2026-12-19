const { test, expect } = require("@playwright/test");

const generalServicePages = [
    "index.html",
    "ride.html",
    "delivery.html",
    "marketplace.html",
    "earn.html",
    "jobs.html",
    "contact.html",
    "support.html",
    "terms.html",
    "register.html",
    "ambassador-dashboard.html",
    "admin.html",
    "customer-dashboard.html",
    "partner-agreement.html"
];

test.describe("General service positioning", () => {
    for (const path of generalServicePages) {
        test(`${path} is not restricted to a single campus or city`, async ({ request }) => {
            const response = await request.get(`./${path}`);
            expect(response.status()).toBeLessThan(400);
            const html = await response.text();
            expect(html).not.toMatch(/LAUTECH|Ogbomoso|Ogbomosho|Oyo State|campus[- ]only/i);
        });
    }
});
