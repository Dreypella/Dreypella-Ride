"use strict";

const ROLE_METHODS = Object.freeze({
    WALKER: ["WALKER"],
    RIDER: ["RIDER", "BICYCLIST"],
    DRIVER: ["DRIVER", "VEHICLE"]
});

function isPaymentEligible(delivery) {
    if (!delivery) return false;

    const payer = String(delivery.payer || "").toUpperCase();
    const paymentStatus = String(delivery.paymentStatus || "").toUpperCase();
    const status = String(delivery.status || "").toUpperCase();
    const paymentMethod = String(delivery.paymentMethod || "").toUpperCase();

    if (payer === "SENDER") {
        return paymentStatus === "PAID" &&
            status === "PAYMENT_CONFIRMED" &&
            ["WALLET", "PAYSTACK"].includes(paymentMethod);
    }

    if (payer === "RECEIVER") {
        return delivery.deliveryType === "LOCAL" &&
            paymentStatus === "PAID" &&
            status === "PAYMENT_CONFIRMED" &&
            paymentMethod === "PAYSTACK";
    }

    return false;
}

function isPartnerMethodEligible(role, method) {
    const allowed = ROLE_METHODS[String(role || "").toUpperCase()];
    return Boolean(allowed && allowed.includes(String(method || "").toUpperCase()));
}

module.exports = { isPaymentEligible, isPartnerMethodEligible };
