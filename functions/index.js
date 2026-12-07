const admin = require("firebase-admin");

admin.initializeApp();

const { onCall } = require("firebase-functions/v2/https");

const walletFunctions = require("./wallet-functions");
const walletPayments = require("./firebase-functions");
const adminWallet = require("./adminWallet");
const adminWithdrawals = require("./adminWithdrawals");
const adminRides = require("./adminRides");
const rideExpiryCleanup = require("./rideExpiryCleanup");
const rideConsolidation = require("./rideConsolidation");
const marketplaceOrders = require("./marketplaceOrders");

// Adapt the existing data/context handlers to the Firebase Functions v2
// callable request contract while preserving their tested business logic.
function createConsolidationCallable(handler) {
    return onCall(request =>
        handler(
            request.data || {},
            { auth: request.auth }
        )
    );
}

module.exports = {
    ...walletFunctions,
    ...walletPayments,
    ...adminWallet,
    ...adminWithdrawals,
    ...adminRides,
    ...rideExpiryCleanup,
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
    findConsolidationCandidates: createConsolidationCallable(
        rideConsolidation.findConsolidationCandidates
    ),
    proposeRideConsolidation: createConsolidationCallable(
        rideConsolidation.proposeRideConsolidation
    ),
    respondToRideConsolidation: createConsolidationCallable(
        rideConsolidation.respondToRideConsolidation
    )
};
