"use strict";

const assert = require("node:assert/strict");
const admin = require("../functions/firebase-admin-compat");

const PROJECT_ID = process.env.GCLOUD_PROJECT || "dreypella-ride-4";
const AUTH_EMULATOR = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const FIRESTORE_EMULATOR = process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080";
const FUNCTIONS_ORIGIN = process.env.FUNCTIONS_EMULATOR_ORIGIN || "http://127.0.0.1:5001";
const CUSTOMER_EMAIL = "qa.customer@example.com";
const CUSTOMER_PASSWORD = process.env.QA_TEST_PASSWORD;
const API_KEY = process.env.FIREBASE_WEB_API_KEY || "emulator-test-api-key";

admin.initializeApp({ projectId: PROJECT_ID });
const db = admin.firestore();

async function jsonRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(`HTTP ${response.status} from ${url}: ${JSON.stringify(body)}`);
        error.status = response.status;
        throw error;
    }
    return body;
}

async function authenticate(email, expectedUid) {
    const result = await jsonRequest(
        `http://${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`,
        {
            method: "POST",
            body: JSON.stringify({
                email,
                password: CUSTOMER_PASSWORD,
                returnSecureToken: true
            })
        }
    );
    assert.ok(result.idToken, "Auth emulator must issue an authenticated ID token");
    assert.equal(result.localId, expectedUid);
    return result.idToken;
}

async function authenticateCustomer() {
    return authenticate(CUSTOMER_EMAIL, "qa-customer");
}

async function expectPermissionDenied(name, idToken, data) {
    const response = await fetch(`${FUNCTIONS_ORIGIN}/${PROJECT_ID}/us-central1/${name}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({ data })
    });
    const body = await response.json().catch(() => ({}));
    const errorCode = String(body.error?.status || body.error?.code || "");
    assert.ok(
        (!response.ok || body.error) && /PERMISSION_DENIED|permission-denied/i.test(errorCode),
        `${name} must reject the unauthorized role with permission-denied; received HTTP ${response.status} and ${errorCode || "no callable error"}`
    );
}

async function callFunction(name, idToken, data) {
    let result;
    for (let attempt = 0; attempt < 60; attempt += 1) {
        try {
            result = await jsonRequest(
                `${FUNCTIONS_ORIGIN}/${PROJECT_ID}/us-central1/${name}`,
                {
                    method: "POST",
                    headers: { Authorization: `Bearer ${idToken}` },
                    body: JSON.stringify({ data })
                }
            );
            break;
        } catch (error) {
            if (error.status !== 404 || attempt === 59) throw error;
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
    if (result.error) {
        throw new Error(`${name} callable failed: ${result.error.message || JSON.stringify(result.error)}`);
    }
    assert.ok(Object.prototype.hasOwnProperty.call(result, "result"), `${name} must return callable result envelope`);
    return result.result;
}

async function main() {
    if (!process.env.PAYSTACK_TEST_SECRET_KEY || !process.env.PAYSTACK_TEST_SECRET_KEY.startsWith("sk_test_")) {
        throw new Error("PAYSTACK_TEST_SECRET_KEY is missing or is not a Paystack test secret. Add the GitHub Actions secret PAYSTACK_TEST_SECRET_KEY; never use a live secret in this test.");
    }

    assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "Firestore emulator must be configured");
    assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST, "Auth emulator must be configured");

    const idToken = await authenticateCustomer();

    const deliveryQuote = await callFunction("calculateDeliveryQuote", idToken, {
        distanceKm: 10,
        method: "RIDER",
        size: "SMALL",
        weight: 1
    });
    assert.equal(deliveryQuote.success, true);
    assert.equal(deliveryQuote.customerPrice, 1600,
        "Delivery quote must preserve the configured ₦150/km rate and ₦100 base fare.");

    const marketplaceOrder = await callFunction("createMarketplaceOrder", idToken, {
        customerName: "QA Customer",
        customerPhone: "08000000000",
        customerEmail: "qa.customer@example.com",
        deliveryAddress: {
            address: "1 Test Road",
            city: "Ogbomoso",
            state: "Oyo"
        },
        paymentMethod: "WALLET",
        checkoutRequestId: "qa-marketplace-checkout-001",
        items: [{ productId: "qa-marketplace-product", quantity: 1 }]
    });
    assert.equal(marketplaceOrder.success, true);
    assert.equal(marketplaceOrder.total, 1050);
    const marketplaceRecord = await db.collection("marketplaceOrders").doc(marketplaceOrder.orderId).get();
    assert.equal(marketplaceRecord.data().customerId, "qa-customer");
    assert.equal(marketplaceRecord.data().paymentStatus, "UNPAID");
    assert.equal(marketplaceRecord.data().deliveryFeeStatus, "QUOTE_REQUIRED");

    const tripId = "qa-authenticated-ride-trip";
    await db.collection("trips").doc(tripId).set({
        status: "AVAILABLE",
        fare: 1250,
        departureTime: "2027-01-15T09:00:00.000Z",
        gatheringPoint: "QA Test Pickup",
        groups: [{
            groupId: "QA-TEST-GROUP",
            gatheringPoint: "QA Test Pickup",
            vehicle: "QA Test Vehicle",
            driverName: "QA Test Driver",
            capacity: 8,
            availableSeats: 8,
            bookedSeatNumbers: []
        }]
    });

    const custom = await callFunction("createCustomRideRequest", idToken, {
        passengerName: "QA Customer",
        passengerPhone: "08000000000",
        fromCity: "Ogbomoso",
        toCity: "Ibadan",
        travelDate: "2027-01-15",
        preferredTime: "09:00",
        seats: 2
    });
    assert.equal(custom.success, true);
    assert.equal(custom.status, "REQUESTED");
    const customRecord = await db.collection("rideBookings").doc(custom.bookingId).get();
    assert.equal(customRecord.data().userId, "qa-customer");
    assert.equal(customRecord.data().requestType, "CUSTOM_REQUEST");

    const scheduled = await callFunction("createRideBooking", idToken, {
        tripId,
        groupId: "QA-TEST-GROUP",
        checkoutRequestId: "qa-scheduled-checkout-001",
        passengerName: "QA Customer",
        passengerPhone: "08000000000",
        seats: 2
    });
    assert.equal(scheduled.success, true);
    assert.ok(scheduled.bookingId);
    assert.equal(scheduled.status, "PENDING_PAYMENT");
    assert.equal(scheduled.totalFare, 2500);

    const bookingSnapshot = await db.collection("rideBookings").doc(scheduled.bookingId).get();
    assert.equal(bookingSnapshot.data().userId, "qa-customer");
    assert.equal(bookingSnapshot.data().paymentStatus, "UNPAID");
    assert.deepEqual(bookingSnapshot.data().assignedSeatNumbers.length, 2);

    const payment = await callFunction("initializeRidePayment", idToken, {
        bookingId: scheduled.bookingId
    });
    assert.equal(payment.success, true);
    assert.equal(payment.bookingId, scheduled.bookingId);
    assert.equal(payment.amount, 2500);
    assert.match(payment.authorizationUrl, /^https:\/\/checkout\.paystack\.com\//);
    const paymentSnapshot = await db.collection("ridePayments").doc(payment.reference).get();
    assert.equal(paymentSnapshot.data().userId, "qa-customer");
    assert.equal(paymentSnapshot.data().amountKobo, 250000);
    assert.equal(paymentSnapshot.data().currency, "NGN");
    assert.equal(paymentSnapshot.data().status, "PENDING");

    const vendorToken = await authenticate("qa.vendor@dreypella.test", "qa-vendor");
    const adminToken = await authenticate("qa.admin@dreypella.test", "qa-admin");
    const ambassadorToken = await authenticate("qa.ambassador@dreypella.test", "qa-ambassador");

    const lifecycleOrderId = "qa-vendor-admin-lifecycle-order";
    await db.collection("marketplaceOrders").doc(lifecycleOrderId).set({
        orderReference: "QA-LIFECYCLE-001",
        customerId: "qa-customer",
        vendorId: "qa-vendor",
        vendorGross: 1000,
        subtotal: 1000,
        platformFee: 50,
        total: 1050,
        paymentStatus: "PAID",
        paymentMethod: "WALLET",
        status: "PENDING",
        orderStatus: "PENDING",
        items: [{ productId: "qa-marketplace-product", quantity: 1 }],
        createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    await expectPermissionDenied("updateMarketplaceOrderStatus", idToken, {
        orderId: lifecycleOrderId,
        status: "ACCEPTED"
    });

    for (const status of ["ACCEPTED", "PROCESSING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "COMPLETED"]) {
        const updated = await callFunction("updateMarketplaceOrderStatus", vendorToken, {
            orderId: lifecycleOrderId,
            status
        });
        assert.equal(updated.success, true);
        assert.equal(updated.status, status);
    }

    const earningSnapshot = await db.collection("vendorEarnings").doc(lifecycleOrderId).get();
    assert.equal(earningSnapshot.exists, true);
    assert.equal(earningSnapshot.data().vendorId, "qa-vendor");
    assert.equal(earningSnapshot.data().vendorGross, 1000);
    assert.equal(earningSnapshot.data().status, "PENDING_SETTLEMENT");

    await expectPermissionDenied("recordVendorSettlement", vendorToken, {
        earningId: lifecycleOrderId,
        amount: 1000,
        bankTransferReference: "QA-UNAUTHORIZED-SETTLEMENT"
    });

    const settlement = await callFunction("recordVendorSettlement", adminToken, {
        earningId: lifecycleOrderId,
        amount: 1000,
        bankTransferReference: "QA-ADMIN-SETTLEMENT-001"
    });
    assert.equal(settlement.success, true);
    assert.equal(settlement.alreadyProcessed, false);
    const settledEarning = await db.collection("vendorEarnings").doc(lifecycleOrderId).get();
    assert.equal(settledEarning.data().status, "SETTLED");
    assert.equal(settledEarning.data().settlementStatus, "PAID");
    assert.equal((await db.collection("vendorSettlements").doc(lifecycleOrderId).get()).exists, true);

    await db.collection("users").doc("qa-vendor").update({
        partnerAgreementAccepted: true,
        agreementRole: "VENDOR"
    });
    await db.collection("vendors").doc("qa-vendor").update({
        status: "DRAFT",
        applicationStatus: "DRAFT"
    });

    const vendorApplication = await callFunction("submitMarketplaceVendorApplication", vendorToken, {
        businessName: "QA General Store",
        category: "GENERAL",
        description: "Authenticated QA vendor application.",
        phone: "08000000000",
        email: "qa.vendor@example.com",
        addressLine: "1 Test Road",
        city: "Lagos",
        state: "Lagos",
        country: "Nigeria"
    });
    assert.equal(vendorApplication.success, true);
    assert.equal(vendorApplication.status, "PENDING");
    assert.equal((await db.collection("vendors").doc("qa-vendor").get()).data().status, "PENDING");

    await expectPermissionDenied("updateMarketplaceVendorStatus", vendorToken, {
        vendorId: "qa-vendor",
        status: "APPROVED"
    });
    const vendorApproval = await callFunction("updateMarketplaceVendorStatus", adminToken, {
        vendorId: "qa-vendor",
        status: "APPROVED"
    });
    assert.equal(vendorApproval.success, true);
    assert.equal(vendorApproval.status, "APPROVED");
    assert.equal((await db.collection("vendors").doc("qa-vendor").get()).data().status, "APPROVED");

    const ambassadorCode = await callFunction("ensureReferralCode", ambassadorToken, {});
    assert.equal(ambassadorCode.success, true);
    assert.equal(ambassadorCode.referralCode, "DRPQA-AMBASSADOR");
    const ambassadorProfile = await db.collection("users").doc("qa-ambassador").get();
    assert.equal(ambassadorProfile.data().referralCode, ambassadorCode.referralCode);
    const referralCodeRecord = await db.collection("referralCodes").doc(ambassadorCode.referralCode).get();
    assert.equal(referralCodeRecord.data().userId, "qa-ambassador");

    console.log("PASS: authenticated delivery quote uses the configured ₦150/km pricing.");
    console.log("PASS: authenticated Marketplace checkout creates a pending order with the 5% commission and delivery quote requirement.");
    console.log("PASS: authenticated customer custom journey request persisted through the Functions emulator.");
    console.log("PASS: authenticated scheduled ride booking created, fare calculated, and seats held.");
    console.log("PASS: Paystack test-mode checkout initialized and returned a real checkout authorization URL.");
    console.log("PASS: Vendor fulfilled a paid order through completion and generated pending earnings.");
    console.log("PASS: Vendor application submitted with valid details; only Admin could approve it.");
    console.log("PASS: Admin recorded vendor settlement; vendor self-settlement and customer fulfilment escalation were denied.");
    console.log("PASS: Ambassador referral code was created and persisted.");
    console.log("NOTE: this validates checkout initialization, not a completed card charge or successful Paystack verification.");
    console.log(`PAYMENT_REFERENCE=${payment.reference}`);
    console.log(`PAYMENT_CHECKOUT_HOST=${new URL(payment.authorizationUrl).host}`);
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
