"use strict";

const assert = require("node:assert/strict");
const { isPaymentEligible, isPartnerMethodEligible } = require("./deliveryAssignmentLogic");

const sender = { payer: "SENDER", paymentStatus: "PAID", status: "PAYMENT_CONFIRMED", paymentMethod: "PAYSTACK" };
assert.equal(isPaymentEligible(sender), true);
assert.equal(isPaymentEligible({ ...sender, paymentStatus: "PAYMENT_PENDING" }), false);
assert.equal(isPaymentEligible({ ...sender, status: "PAYMENT_PENDING" }), false);
assert.equal(isPaymentEligible({ ...sender, paymentMethod: "CASH" }), false);

const receiver = { payer: "RECEIVER", deliveryType: "LOCAL", paymentStatus: "PAID", status: "PAYMENT_CONFIRMED", paymentMethod: "PAYSTACK" };
assert.equal(isPaymentEligible(receiver), true);
assert.equal(isPaymentEligible({ ...receiver, paymentStatus: "PAYMENT_PENDING" }), false);
assert.equal(isPaymentEligible({ ...receiver, deliveryType: "INTERSTATE" }), false);
assert.equal(isPaymentEligible({ ...receiver, paymentMethod: "POD" }), false);

assert.equal(isPartnerMethodEligible("WALKER", "WALKER"), true);
assert.equal(isPartnerMethodEligible("RIDER", "RIDER"), true);
assert.equal(isPartnerMethodEligible("RIDER", "BICYCLIST"), true);
assert.equal(isPartnerMethodEligible("DRIVER", "VEHICLE"), true);
assert.equal(isPartnerMethodEligible("WALKER", "RIDER"), false);
assert.equal(isPartnerMethodEligible("RIDER", "DRIVER"), false);
assert.equal(isPartnerMethodEligible("SUPPORT", "RIDER"), false);

console.log("Delivery assignment eligibility tests passed.");
