"use strict";

const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");

admin.initializeApp({ projectId: "dreypella-ride-unit-tests" });

const {
    isValidCoordinates,
    isActiveDeliveryStatus,
    isEligiblePartner,
    canPartnerTrackDelivery
} = require("./partnerLocation");

// Geographic bounds and invalid/missing coordinates.
assert.equal(isValidCoordinates(0, 0), true);
assert.equal(isValidCoordinates(90, 180), true);
assert.equal(isValidCoordinates(-90, -180), true);
assert.equal(isValidCoordinates(90.0001, 0), false);
assert.equal(isValidCoordinates(-90.0001, 0), false);
assert.equal(isValidCoordinates(0, 180.0001), false);
assert.equal(isValidCoordinates(0, -180.0001), false);
assert.equal(isValidCoordinates(null, 0), false);
assert.equal(isValidCoordinates(0, null), false);

// Only operational delivery states permit live tracking.
for (const status of ["PARTNER_ASSIGNED", "PICKED_UP", "IN_TRANSIT"]) {
    assert.equal(isActiveDeliveryStatus(status), true, status);
    assert.equal(isActiveDeliveryStatus(status.toLowerCase()), true, status);
}
for (const status of ["", "PENDING", "PAYMENT_CONFIRMED", "DELIVERED", "CANCELLED"]) {
    assert.equal(isActiveDeliveryStatus(status), false, status);
}

// Only active, operational delivery partner accounts may update location.
assert.equal(isEligiblePartner({ role: "WALKER" }), true);
assert.equal(isEligiblePartner({ role: "RIDER", accountStatus: "ACTIVE" }), true);
assert.equal(isEligiblePartner({ role: "DRIVER", accountStatus: "SUSPENDED" }), false);
assert.equal(isEligiblePartner({ role: "WALKER", suspended: true }), false);
assert.equal(isEligiblePartner({ role: "RIDER", disabled: true }), false);
assert.equal(isEligiblePartner({ role: "CUSTOMER" }), false);
assert.equal(isEligiblePartner(null), false);

// A partner can track only a delivery assigned to that exact account.
assert.equal(
    canPartnerTrackDelivery("partner-1", {
        partnerId: "partner-1",
        status: "IN_TRANSIT"
    }),
    true
);
assert.equal(
    canPartnerTrackDelivery("partner-1", {
        partnerId: "partner-2",
        status: "IN_TRANSIT"
    }),
    false
);
assert.equal(
    canPartnerTrackDelivery("partner-1", {
        partnerId: "partner-1",
        status: "DELIVERED"
    }),
    false
);
assert.equal(canPartnerTrackDelivery("", { partnerId: "", status: "IN_TRANSIT" }), false);
assert.equal(canPartnerTrackDelivery("partner-1", null), false);

console.log("Partner location authorization tests passed.");
