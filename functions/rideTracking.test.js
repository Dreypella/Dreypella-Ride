"use strict";

const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");

admin.initializeApp({ projectId: "dreypella-ride-tracking-tests" });

const {
    normalizeCoordinate,
    isEligibleDriver,
    isEligibleCustomer,
    isLiveTrip,
    findAssignedGroup,
    locationDocumentId
} = require("./rideTracking");

assert.equal(normalizeCoordinate(8.1, -90, 90), 8.1);
assert.equal(normalizeCoordinate(-181, -180, 180), null);
assert.equal(normalizeCoordinate("invalid", -90, 90), null);

assert.equal(isEligibleDriver({ role: "DRIVER" }), true);
assert.equal(isEligibleDriver({ role: "DRIVER", accountStatus: "ACTIVE" }), true);
assert.equal(isEligibleDriver({ role: "DRIVER", accountStatus: "SUSPENDED" }), false);
assert.equal(isEligibleDriver({ role: "DRIVER", suspended: true }), false);
assert.equal(isEligibleDriver({ role: "RIDER" }), false);

assert.equal(isEligibleCustomer({ role: "CUSTOMER" }), true);
assert.equal(isEligibleCustomer({ role: "CUSTOMER", accountStatus: "SUSPENDED" }), false);
assert.equal(isEligibleCustomer({ role: "DRIVER" }), false);
assert.equal(isLiveTrip({ status: "IN_PROGRESS" }), true);
assert.equal(isLiveTrip({ status: "ACTIVE" }), true);
assert.equal(isLiveTrip({ status: "AVAILABLE" }), false);
assert.equal(isLiveTrip({ status: "COMPLETED" }), false);

const trip = {
    groups: [
        { groupId: "BUS-A", driverId: "driver-1" },
        { groupId: "BUS-B", driverId: "driver-2" }
    ]
};
assert.deepEqual(findAssignedGroup(trip, "BUS-A", "driver-1"), trip.groups[0]);
assert.equal(findAssignedGroup(trip, "BUS-A", "driver-2"), null);
assert.equal(findAssignedGroup(trip, "MISSING", "driver-1"), null);
assert.equal(locationDocumentId("trip/one", "BUS A"), "trip%2Fone__BUS%20A");

console.log("Ride tracking coordinate, customer/driver eligibility, active-session, assignment and location-key tests passed.");
