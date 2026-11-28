const admin = require("firebase-admin");

admin.initializeApp();

const walletFunctions = require("./wallet-functions");
const walletPayments = require("./firebase-functions");
const adminWallet = require("./adminWallet");
const adminWithdrawals = require("./adminWithdrawals");
const adminRides = require("./adminRides");
const rideExpiryCleanup = require("./rideExpiryCleanup");
const marketplaceOrders = require("./marketplaceOrders");
const marketplaceOrderCleanup = require("./marketplaceOrderCleanup");

module.exports = {
    ...walletFunctions,
    ...walletPayments,
    ...adminWallet,
    ...adminWithdrawals,
    ...adminRides,
    ...rideExpiryCleanup,
    ...marketplaceOrders,
    ...marketplaceOrderCleanup
};
