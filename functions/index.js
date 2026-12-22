const admin = require("./firebase-admin-compat");

admin.initializeApp();

const { onCall } = require("firebase-functions/v2/https");
const { toCallableError } = require("./callableErrors");

const walletFunctions = require("./wallet-functions");
const walletPayments = require("./firebase-functions");
const adminWallet = require("./adminWallet");
const adminWithdrawals = require("./adminWithdrawals");
const adminRides = require("./adminRides");
const rideExpiryCleanup = require("./rideExpiryCleanup");
const deliveryCompletion = require("./deliveryCompletion");
const marketplaceOrders = require("./marketplaceOrders");
const advancedMarketplaceOrders = require("./advancedMarketplaceOrders");
const marketplaceOrderCleanup = require("./marketplaceOrderCleanup");
const whatsappWebhook = require("./whatsappWebhook");
const vendorPayouts = require("./vendorPayouts");
const pushNotifications = require("./pushNotifications");
const marketplaceProductModeration = require("./marketplaceProductModeration");
const publicVendorStores = require("./publicVendorStores");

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
    ...advancedMarketplaceOrders,
    ...marketplaceOrderCleanup,
    ...vendorPayouts,
    ...pushNotifications,
    ...marketplaceProductModeration,
    ...publicVendorStores,
    whatsappWebhook: whatsappWebhook.whatsappWebhook,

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
            throw toCallableError(error, "Unable to verify delivery OTP.");
        }
    }),

    createMarketplaceOrder: onCall(async request => {
        try {
            return await marketplaceOrders.createMarketplaceOrder(
                request.data || {},
                { auth: request.auth }
            );
        } catch (error) {
            console.error("Marketplace order creation error:", error);
            throw toCallableError(error, "Unable to create marketplace order.");
        }
    }),

    updateMarketplaceOrderStatus: onCall(async request => {
        try {
            return await marketplaceOrders.updateMarketplaceOrderStatus(
                request.data || {},
                { auth: request.auth }
            );
        } catch (error) {
            console.error("Marketplace order status error:", error);
            throw toCallableError(error, "Unable to update marketplace order.");
        }
    }),

    recordVendorSettlement: onCall(async request => {
        try {
            return await marketplaceOrders.recordVendorSettlement(
                request.data || {},
                { auth: request.auth }
            );
        } catch (error) {
            console.error("Vendor settlement error:", error);
            throw toCallableError(error, "Unable to record vendor settlement.");
        }
    })
};
