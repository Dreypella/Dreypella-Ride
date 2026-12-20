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

async function authenticateCustomer() {
    const result = await jsonRequest(
        `http://${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`,
        {
            method: "POST",
            body: JSON.stringify({
                email: CUSTOMER_EMAIL,
                password: CUSTOMER_PASSWORD,
                returnSecureToken: true
            })
        }
    );
    assert.ok(result.idToken, "Auth emulator must issue a customer ID token");
    assert.equal(result.localId, "qa-customer");
    return result.idToken;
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

    console.log("PASS: authenticated delivery quote uses the configured ₦150/km pricing.");
    console.log("PASS: authenticated Marketplace checkout creates a pending order with the 5% commission and delivery quote requirement.");
    console.log("PASS: authenticated customer custom journey request persisted through the Functions emulator.");
    console.log("PASS: authenticated scheduled ride booking created, fare calculated, and seats held.");
    console.log("PASS: Paystack test-mode checkout initialized and returned a real checkout authorization URL.");
    console.log("NOTE: this validates checkout initialization, not a completed card charge or successful Paystack verification.");
    console.log(`PAYMENT_REFERENCE=${payment.reference}`);
    console.log(`PAYMENT_CHECKOUT_HOST=${new URL(payment.authorizationUrl).host}`);
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
