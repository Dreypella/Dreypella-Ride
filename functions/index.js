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
const deliveryCreation = require("./deliveryCreation");
const deliveryAssignment = require("./deliveryAssignment");
const deliveryCompletion = require("./deliveryCompletion");
const deliveryPayments = require("./deliveryPayments");
const partnerLocation = require("./partnerLocation");
const receiverPayments = require("./receiverPayments");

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
    // Delivery operations use authenticated callable endpoints. The Admin SDK
    // remains the only writer for assignment, OTP verification and settlement.
    createDelivery: onCall(request =>
        deliveryCreation.createDelivery(
            request.data || {},
            { auth: request.auth }
        )
    ),
    getDeliveryQuote: onCall(request =>
        deliveryCreation.calculateDeliveryQuote(
            request.data || {},
            { auth: request.auth }
        )
    ),
    // Keep the original frontend callable name while exposing the newer alias.
    calculateDeliveryQuote: onCall(request =>
        deliveryCreation.calculateDeliveryQuote(
            request.data || {},
            { auth: request.auth }
        )
    ),
    acceptDelivery: onCall(request =>
        deliveryAssignment.acceptDelivery(
            request.data || {},
            { auth: request.auth }
        )
    ),
    getAvailableDeliveries: onCall(request =>
        deliveryAssignment.getAvailableDeliveries(
            request.data || {},
            { auth: request.auth }
        )
    ),
    verifyDeliveryPickup: onCall(request =>
        deliveryCompletion.verifyDeliveryPickup(
            request.data || {},
            { auth: request.auth }
        )
    ),
    verifyDeliveryOtp: onCall(request =>
        deliveryCompletion.verifyDeliveryOtp(
            request.data || {},
            { auth: request.auth }
        )
    ),
    completeDelivery: onCall(request =>
        deliveryCompletion.completeDelivery(
            request.data || {},
            { auth: request.auth }
        )
    ),
    initializeDeliveryPayment: onCall(request =>
        deliveryPayments.initializeDeliveryPayment(
            request.data || {},
            { auth: request.auth }
        )
    ),
    verifyDeliveryPayment: onCall(request =>
        deliveryPayments.verifyDeliveryPayment(
            request.data || {},
            { auth: request.auth }
        )
    ),
    updatePartnerLocation: onCall(request =>
        partnerLocation.updatePartnerLocation(
            request.data || {},
            { auth: request.auth }
        )
    ),
    // Receiver payment links use high-entropy tokens as their credential.
    // Only link creation requires the authenticated sender; the receiver
    // endpoints intentionally support recipients without Dreypella accounts.
    createReceiverPaymentRequest: onCall(request =>
        receiverPayments.createReceiverPaymentRequest(
            request.data || {},
            { auth: request.auth }
        )
    ),
    getReceiverPaymentRequest: onCall(request =>
        receiverPayments.getReceiverPaymentRequest(
            request.data || {}
        )
    ),
    initializeReceiverPayment: onCall(request =>
        receiverPayments.initializeReceiverPayment(
            request.data || {}
        )
    ),
    verifyReceiverPayment: onCall(request =>
        receiverPayments.verifyReceiverPayment(
            request.data || {}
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
