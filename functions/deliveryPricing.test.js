"use strict";

const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");
admin.initializeApp({ projectId: "demo-dreypella-delivery-pricing-test" });
const { calculateCustomerPrice } = require("./deliveryCreation");

const adminPricing = {
    baseDeliveryFare: 100,
    pricePerKm: 25,
    mediumPackageFee: 40,
    largePackageFee: 80,
    extraWeightPerKg: 10,
    walkerDifferencePercentage: 10,
    bicyclistDifferencePercentage: 5,
    riderDifferencePercentage: 0,
    vehicleDifferencePercentage: 20,
    minimumDeliveryFee: 150,
    maximumDeliveryFee: 2000
};

assert.equal(
    calculateCustomerPrice(10, "RIDER", "MEDIUM", 2, adminPricing),
    400,
    "Rider price must use the Admin base fare, per-km rate, medium package and excess-weight charges."
);
assert.equal(
    calculateCustomerPrice(10, "WALKER", "MEDIUM", 2, adminPricing),
    400,
    "Walker adjustment must apply to the configured fare before rounding."
);
assert.equal(
    calculateCustomerPrice(10, "BICYCLIST", "LARGE", 1, adminPricing),
    450,
    "Bicyclist adjustment and large-package surcharge must use Admin configuration."
);
assert.equal(
    calculateCustomerPrice(10, "DRIVER", "SMALL", 1, adminPricing),
    300,
    "Vehicle adjustment must use the configured percentage."
);
assert.equal(
    calculateCustomerPrice(1, "RIDER", "SMALL", 1, {
        ...adminPricing,
        minimumDeliveryFee: 275
    }),
    300,
    "Minimum fare must be applied before rounding up to the next ₦50."
);
assert.equal(
    calculateCustomerPrice(100, "RIDER", "LARGE", 10, {
        ...adminPricing,
        maximumDeliveryFee: 950
    }),
    950,
    "Maximum fare must cap the calculated price."
);
assert.throws(
    () => calculateCustomerPrice(10, "UNKNOWN", "SMALL", 1, adminPricing),
    /Invalid delivery method/
);

console.log("PASS: delivery prices remain driven by Admin-configured base fare, per-km rate, method adjustments, package surcharges, weight, min/max bounds and ₦50 rounding.");
