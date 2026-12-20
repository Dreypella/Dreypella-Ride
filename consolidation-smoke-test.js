const assert = require("node:assert/strict");

try {
    const functions = require("./functions");

    const modules = {
        rideConsolidation: require("./functions/rideConsolidation"),
        rideBooking: require("./functions/rideBooking"),
        rideReservations: require("./functions/rideReservations"),
        rideTracking: require("./functions/rideTracking"),
        referralCodes: require("./functions/referralCodes"),
        ridePayments: require("./functions/ridePayments"),
        rideRequests: require("./functions/rideRequests"),
        deliveryCreation: require("./functions/deliveryCreation"),
        deliveryAssignment: require("./functions/deliveryAssignment"),
        deliveryCompletion: require("./functions/deliveryCompletion"),
        deliveryPayments: require("./functions/deliveryPayments"),
        partnerLocation: require("./functions/partnerLocation"),
        marketplaceOrders: require("./functions/marketplaceOrders"),
        advancedMarketplaceOrders: require("./functions/advancedMarketplaceOrders"),
        marketplaceOrderCleanup: require("./functions/marketplaceOrderCleanup"),
        whatsappWebhook: require("./functions/whatsappWebhook"),
        receiverPayments: require("./functions/receiverPayments"),
        bankFunctions: require("./functions/bankFunctions"),
        vendorPayouts: require("./functions/vendorPayouts"),
        pushNotifications: require("./functions/pushNotifications")
    };

    const expected = {
        rideConsolidation: [
            "findConsolidationCandidates",
            "proposeRideConsolidation",
            "respondToRideConsolidation"
        ],
        rideBooking: ["createRideBooking"],
        rideReservations: ["reserveRideForPayOnDeparture", "cancelRideBooking"],
        rideTracking: [
            "updateRideDriverLocation",
            "stopRideDriverTracking",
            "getRideDriverLocation"
        ],
        referralCodes: ["ensureReferralCode"],
        ridePayments: ["initializeRidePayment", "verifyRidePayment"],
        rideRequests: ["createCustomRideRequest"],
        deliveryCreation: ["createDelivery", "calculateDeliveryQuote"],
        deliveryAssignment: ["acceptDelivery", "getAvailableDeliveries"],
        deliveryCompletion: [
            "verifyDeliveryPickup",
            "verifyDeliveryOtp",
            "completeDelivery"
        ],
        deliveryPayments: [
            "initializeDeliveryPayment",
            "verifyDeliveryPayment"
        ],
        partnerLocation: ["updatePartnerLocation"],
        marketplaceOrders: [
            "createMarketplaceOrder",
            "updateMarketplaceOrderStatus",
            "recordVendorSettlement"
        ],
        advancedMarketplaceOrders: [
            "createMarketplaceOrderRequest",
            "updateMarketplaceVendorReadiness",
            "createMarketplaceDeliveryQuote",
            "acceptMarketplaceDeliveryQuote",
            "cancelMarketplaceOrder",
            "saveVendorPickupLocation",
            "assignMarketplaceDeliveryPartner",
            "markMarketplaceDeliveryInTransit",
            "getMarketplaceDeliveryOtp",
            "completeMarketplaceDeliveryJob",
            "saveMarketplaceProduct",
            "deactivateMarketplaceProduct",
            "approveMarketplaceProduct",
            "updateMarketplaceVendorStatus",
            "rejectMarketplaceProduct",
            "deactivateMarketplaceProductAdmin",
            "submitMarketplaceVendorApplication",
            "refundMarketplaceOrderToWallet",
            "saveMarketplaceHub",
            "confirmMarketplaceHubIntake"
        ],
        marketplaceOrderCleanup: ["expireStaleMarketplaceOrders"],
        whatsappWebhook: ["whatsappWebhook"],
        bankFunctions: ["getBanks", "verifyBankAccount"],
        receiverPayments: [
            "createReceiverPaymentRequest",
            "getReceiverPaymentRequest",
            "initializeReceiverPayment",
            "verifyReceiverPayment"
        ],
        vendorPayouts: [
            "requestVendorPayout",
            "approveVendorPayoutRequest",
            "declineVendorPayoutRequest"
        ],
        pushNotifications: [
            "registerPushToken",
            "removePushToken",
            "sendPushForNotification",
            "notifyMarketplaceOrderCreated",
            "notifyMarketplaceOrderUpdated",
            "notifyMarketplaceVendorFulfilmentUpdated",
            "notifyMarketplaceDeliveryJobUpdated",
            "notifyWalletFundingCompleted",
            "notifyDeliveryUpdated",
            "notifyRideBookingUpdated",
            "notifyReferralCreated",
            "notifyAdminOfVendorPayoutRequest"
        ]
    };

    const callableNames = [
        ...new Set(Object.values(expected).flat()),
        "calculateDeliveryQuote"
    ];

    for (const [moduleName, names] of Object.entries(expected)) {
        for (const name of names) {
            assert.equal(
                typeof modules[moduleName][name],
                "function",
                `${name} must be exported by ${moduleName}`
            );
            assert.equal(
                typeof functions[name],
                "function",
                `${name} must be exported by functions/index.js`
            );
            console.log(`PASS: ${name} is exported by ${moduleName} and Functions entry point`);
        }
    }

    for (const name of callableNames) {
        assert.equal(typeof functions[name], "function", `${name} must be callable`);
    }

    console.log("CALLABLE EXPORT SMOKE TEST PASSED");
} catch (error) {
    console.error("CALLABLE EXPORT SMOKE TEST FAILED:", error);
    process.exitCode = 1;
}
