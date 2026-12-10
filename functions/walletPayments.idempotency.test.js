"use strict";

const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");

admin.initializeApp({ projectId: "dreypella-wallet-idempotency-tests" });

const { assertIdempotentPayment } = require("./walletPayments");

const prior = {
    userId: "customer-1",
    paymentType: "MARKETPLACE",
    orderId: "order-1",
    amount: 105
};

assert.deepEqual(
    assertIdempotentPayment(prior, "customer-1", "MARKETPLACE", "order-1", 105),
    prior
);
assert.throws(
    () => assertIdempotentPayment(prior, "customer-1", "MARKETPLACE", "order-2", 105),
    /different payment/
);
assert.throws(
    () => assertIdempotentPayment(prior, "customer-2", "MARKETPLACE", "order-1", 105),
    /different payment/
);
assert.throws(
    () => assertIdempotentPayment(prior, "customer-1", "DELIVERY", "order-1", 105),
    /different payment/
);
assert.throws(
    () => assertIdempotentPayment(prior, "customer-1", "MARKETPLACE", "order-1", 106),
    /different payment/
);
assert.throws(
    () => assertIdempotentPayment({ userId: "customer-1" }, "customer-1", "MARKETPLACE", "order-1", 105),
    /different payment/
);

console.log("Wallet payment idempotency ownership, type, order and amount tests passed.");
