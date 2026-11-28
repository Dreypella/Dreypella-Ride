const functions = require("firebase-functions");
const { getCustomerTransactions } = require("./customerWallet");
const { initializeWalletFunding, verifyWalletFunding } = require("./walletFunding");
const { requestWalletWithdrawal } = require("./walletWithdrawals");
const { verifyBankAccount } = require("./bankFunctions");

function wrapCallable(handler, fallbackMessage) {
    return functions.https.onCall(async (data, context) => {
        if (!context || !context.auth || !context.auth.uid) {
            throw new functions.https.HttpsError("unauthenticated", "Please sign in first.");
        }
        try {
            return await handler(data || {}, context);
        } catch (error) {
            if (error instanceof functions.https.HttpsError) throw error;
            console.error(fallbackMessage, error);
            throw new functions.https.HttpsError("failed-precondition", error.message || fallbackMessage);
        }
    });
}

module.exports = {
    getCustomerTransactions: wrapCallable(getCustomerTransactions, "Unable to load wallet transactions."),
    initializeWalletFunding: wrapCallable(initializeWalletFunding, "Unable to initialize wallet funding."),
    verifyWalletFunding: wrapCallable(verifyWalletFunding, "Unable to verify wallet funding."),
    requestWalletWithdrawal: wrapCallable(requestWalletWithdrawal, "Unable to request wallet withdrawal."),
    verifyBankAccount: wrapCallable(async (data) => {
        const bankCode = String(data.bankCode || "").trim();
        const accountNumber = String(data.accountNumber || "").trim();
        if (!bankCode || !/^\d{10}$/.test(accountNumber)) {
            throw new functions.https.HttpsError("invalid-argument", "Select a bank and enter a valid 10-digit account number.");
        }
        return { success: true, ...(await verifyBankAccount(bankCode, accountNumber)) };
    }, "Unable to verify this bank account.")
};
