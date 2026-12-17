const admin = require("./firebase-admin-compat");

admin.initializeApp();

const { onCall, HttpsError } = require("firebase-functions/v2/https");

const walletFunctions = require("./wallet-functions");
const walletPayments = require("./firebase-functions");
const adminWallet = require("./adminWallet");
const adminWithdrawals = require("./adminWithdrawals");
const adminRides = require("./adminRides");
const rideExpiryCleanup = require("./rideExpiryCleanup");
const deliveryCompletion = require("./deliveryCompletion");
const marketplaceOrders = require("./marketplaceOrders");

// Most ride, delivery, receiver-payment and partner callables are defined in
// firebase-functions.js with their existing authentication and error mapping.
// Add only the newer endpoints here to avoid shadowing those wrappers.
module.exports = {
    ...walletFunctions,
    ...walletPayments,
    ...adminWallet,
    ...adminWithdrawals,
    ...adminRides,
    ...rideExpiryCleanup,

    // Recipient OTP verification is a separate server-side step before
    // delivery completion. It was not part of the legacy callable bundle.
    verifyDeliveryOtp: onCall(async request => {
        try {
            return await deliveryCompletion.verifyDeliveryOtp(
                request.data || {},
                { auth: request.auth }
            );
        } catch (error) {
            console.error("Delivery OTP verification error:", error);
            throw new HttpsError(
                "failed-precondition",
                error.message || "Unable to verify delivery OTP."
            );
        }
    }),

    createMarketplaceOrder: onCall(request =>
        marketplaceOrders.createMarketplaceOrder(
            request.data || {},
            { auth: request.auth }
        )
    ),

    updateMarketplaceOrderStatus: onCall(request =>
        marketplaceOrders.updateMarketplaceOrderStatus(
            request.data || {},
            { auth: request.auth }
        )
    ),

    recordVendorSettlement: onCall(request =>
        marketplaceOrders.recordVendorSettlement(
            request.data || {},
            { auth: request.auth }
        )
    )
};
