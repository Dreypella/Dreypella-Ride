"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

const root = path.resolve(__dirname, "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("customer wallet initializes a missing wallet and exposes secure funding", async () => {
    const html = read("customer-wallet.html");
    const client = read("customer-wallet.js");
    const walletCreation = read("functions/wallet-functions.js");
    const funding = read("functions/walletFunding.js");
    const paystack = read("functions/paystack.js");

    expect(html).toContain('id="fundWalletButton"');
    expect(html).toContain('id="fundWalletForm"');
    expect(client).toContain('httpsCallable("createUserWallet")');
    expect(client).toContain('httpsCallable(\n                    "initializeWalletFunding"');
    expect(walletCreation).toContain('profileSnapshot.data().role');
    expect(walletCreation).toContain('Wallet type must match the authenticated account role.');
    expect(paystack).toContain('"bank_transfer"');
    expect(paystack).toContain("defineSecret(\"PAYSTACK_SECRET_KEY\")");
    expect(read("functions/firebase-functions.js")).toContain("onCall(PAYSTACK_OPTIONS");
    expect(funding).toContain('payment.status !==');
    expect(funding).toContain('walletTransactionRef');
    expect(funding).toContain('transaction.create(');
});

test("vendor payout requests require a verified bank account and Admin settlement", async () => {
    const client = read("vendor-wallet.js");
    const backend = read("functions/vendorPayouts.js");
    const admin = read("admin-vendor-settlements.js");
    const html = read("admin-vendor-settlements.html");

    expect(client).toContain('httpsCallable("getBanks")');
    expect(client).toContain('httpsCallable("verifyBankAccount")');
    expect(client).toContain('httpsCallable("requestVendorPayout")');
    expect(backend).toContain('role !== "VENDOR"');
    expect(backend).toContain("verifyBankAccount(bankCode, accountNumber)");
    expect(read("functions/firebase-functions.js")).toContain("exports.getBanks = onCall(PAYSTACK_OPTIONS");
    expect(backend).toContain("recordVendorSettlement");
    expect(admin).toContain('httpsCallable("approveVendorPayoutRequest")');
    expect(admin).toContain('httpsCallable("declineVendorPayoutRequest")');
    expect(html).toContain('id="payoutRequestRows"');
});

test("push notification opt-in, token registration and background delivery are connected", async () => {
    const html = read("notifications.html");
    const client = read("push-notifications.js");
    const serviceWorker = read("firebase-messaging-sw.js");
    const backend = read("functions/pushNotifications.js");
    const rules = read("firestore.rules");

    expect(html).toContain('id="enablePushNotifications"');
    expect(html).toContain('firebase-messaging-compat.js');
    expect(client).toContain('httpsCallable("registerPushToken")');
    expect(client).toContain('Notification.requestPermission()');
    expect(serviceWorker).toContain("onBackgroundMessage");
    expect(backend).toContain('onDocumentCreated("notifications/{notificationId}"');
    expect(backend).toContain("sendEachForMulticast");
    expect(backend).toContain('onDocumentCreated("marketplaceOrders/{orderId}"');
    expect(backend).toContain('onDocumentUpdated("marketplaceOrders/{orderId}"');
    expect(backend).toContain('onDocumentUpdated("marketplaceDeliveryJobs/{jobId}"');
    expect(backend).toContain('onDocumentUpdated("walletFundings/{fundingId}"');
    expect(backend).toContain('onDocumentUpdated("deliveries/{deliveryId}"');
    expect(backend).toContain('onDocumentUpdated("rideBookings/{rideId}"');
    expect(backend).toContain('onDocumentCreated("referrals/{referralId}"');
    expect(backend).toContain('onDocumentCreated("vendorPayoutRequests/{requestId}"');
    expect(rules).toContain("match /pushTokens/{tokenId}");
});
