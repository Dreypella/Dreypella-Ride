"use strict";

const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");

admin.initializeApp({ projectId: "dreypella-assignment-unit-tests" });

const {
    calculateDistanceKm,
    isFreshTimestamp,
    isOperablePartner
} = require("./deliveryAssignment");

assert.equal(calculateDistanceKm(0, 0, 0, 0), 0);
assert.ok(Math.abs(calculateDistanceKm(0, 0, 1, 0) - 111.19) < 0.2);
assert.equal(calculateDistanceKm("invalid", 0, 1, 0), null);

const originalNow = Date.now;
try {
    Date.now = () => 1_000_000;
    assert.equal(isFreshTimestamp(999_000), true);
    assert.equal(isFreshTimestamp(940_000), true);
    assert.equal(isFreshTimestamp(939_000), false);
    assert.equal(isFreshTimestamp(1_001_000), false);
    assert.equal(isFreshTimestamp(null), false);
    assert.equal(isFreshTimestamp({ toMillis: () => 999_000 }), true);
} finally {
    Date.now = originalNow;
}

assert.equal(isOperablePartner({ role: "WALKER" }), true);
assert.equal(isOperablePartner({ role: "RIDER", accountStatus: "ACTIVE" }), true);
assert.equal(isOperablePartner({ role: "DRIVER", accountStatus: "SUSPENDED" }), false);
assert.equal(isOperablePartner({ role: "RIDER", suspended: true }), false);
assert.equal(isOperablePartner({ role: "CUSTOMER" }), false);
assert.equal(isOperablePartner(null), false);

console.log("Delivery assignment distance, GPS freshness, and partner eligibility tests passed.");
