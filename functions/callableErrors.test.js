"use strict";

const assert = require("node:assert/strict");
const { HttpsError } = require("firebase-functions/v2/https");
const { classifyMessage, toCallableError } = require("./callableErrors");

assert.equal(classifyMessage("You must be logged in."), "unauthenticated");
assert.equal(classifyMessage("You cannot pay for this record."), "permission-denied");
assert.equal(classifyMessage("Ride booking not found."), "not-found");
assert.equal(classifyMessage("Account number is required."), "invalid-argument");
assert.equal(classifyMessage("Insufficient wallet balance."), "failed-precondition");
assert.equal(classifyMessage("Database connection reset"), "internal");
assert.equal(classifyMessage("Missing or insufficient permissions."), "permission-denied");
assert.equal(classifyMessage("Your partner account is not currently eligible to accept deliveries."), "permission-denied");
assert.equal(classifyMessage("Payment amount does not match the ride fare."), "failed-precondition");
assert.equal(classifyMessage("The pickup verification code is incorrect."), "failed-precondition");
assert.equal(classifyMessage("Seat count must be between 1 and 8."), "invalid-argument");
assert.equal(classifyMessage("Unable to calculate the delivery route."), "unavailable");
assert.equal(classifyMessage("Paystack did not return a payment authorization URL."), "unavailable");
assert.equal(classifyMessage("Paystack returned no transaction data."), "unavailable");
assert.equal(classifyMessage("A marketplace product is out of stock or unavailable."), "failed-precondition");
assert.equal(classifyMessage("Delivery pricing has not been configured by Admin."), "failed-precondition");
assert.equal(classifyMessage("Please select a valid gathering point and vehicle group."), "invalid-argument");
assert.equal(classifyMessage("Minimum wallet funding is ₦100."), "invalid-argument");
assert.equal(classifyMessage("Wallet is not active."), "failed-precondition");
assert.equal(classifyMessage("Unable to calculate recipient payment distances."), "failed-precondition");
assert.equal(classifyMessage("Unable to calculate your distance from the pickup location."), "failed-precondition");
assert.equal(classifyMessage("You must remain online and available to accept a delivery."), "failed-precondition");
assert.equal(classifyMessage("There are not enough seats available in this group."), "failed-precondition");
assert.equal(classifyMessage("You are 8 km from the pickup location. The maximum operational distance for this role is 5 km."), "failed-precondition");

const denied = new HttpsError("permission-denied", "Admin access is required.");
assert.equal(toCallableError(denied, "Fallback"), denied);

const wrappedDenied = toCallableError(new Error("You cannot pay for this record."), "Payment failed.");
assert.equal(wrappedDenied.code, "permission-denied");
assert.equal(wrappedDenied.message, "You cannot pay for this record.");
const firestoreDenied = toCallableError(Object.assign(new Error("Missing or insufficient permissions."), { code: 7 }), "Unable to load records.");
assert.equal(firestoreDenied.code, "permission-denied");

const networkFailure = new Error("fetch failed");
networkFailure.cause = { code: "ECONNRESET" };
const unavailable = toCallableError(networkFailure, "Unable to verify payment.");
assert.equal(unavailable.code, "unavailable");
assert.equal(unavailable.message, "Unable to verify payment.");

const internal = toCallableError(new Error("TypeError: Cannot read properties of undefined"), "Unable to verify payment.");
assert.equal(internal.code, "internal");
assert.equal(internal.message, "Unable to verify payment.");

const shortfall = new Error("Insufficient wallet balance.");
shortfall.code = "INSUFFICIENT_WALLET_BALANCE";
shortfall.shortfall = 250;
shortfall.walletBalance = 750;
shortfall.requiredAmount = 1000;
const mappedShortfall = toCallableError(shortfall, "Payment failed.");
assert.equal(mappedShortfall.code, "failed-precondition");
assert.deepEqual(mappedShortfall.details, {
    code: "INSUFFICIENT_WALLET_BALANCE",
    shortfall: 250,
    walletBalance: 750,
    requiredAmount: 1000
});

console.log("PASS: callable errors preserve authentication and permission codes");
console.log("PASS: validation, missing-record, and business-state errors receive stable codes");
console.log("PASS: unexpected infrastructure errors are reported as internal without leaking details");
