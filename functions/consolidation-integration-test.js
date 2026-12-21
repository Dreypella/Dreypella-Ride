const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");

if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("Safety stop: Firestore Emulator is not configured.");
}

admin.initializeApp({
    projectId: process.env.GCLOUD_PROJECT || "demo-dreypella-test"
});

const db = admin.firestore();
const api = require("./rideConsolidation");
const marketplaceOrders = require("./marketplaceOrders");
const { payWithWallet } = require("./walletPayments");
const { createRideBooking } = require("./rideBooking");
const { reserveRideForPayOnDeparture, cancelRideBooking } = require("./rideReservations");
const { updatePartnerLocation } = require("./partnerLocation");
const {
    updateRideDriverLocation,
    stopRideDriverTracking,
    getRideDriverLocation
} = require("./rideTracking");
const { completeDelivery } = require("./deliveryCompletion");
const { ensureReferralCode } = require("./referralCodes");


async function testReferralCodeInitialization() {
    const newUserId = "rc_test_referral_new_user";
    const referrerId = "rc_test_referral_referrer";
    const legacyUserId = "rc_test_referral_legacy_user";
    const legacyCode = "DRPREFERRER01";

    await db.collection("users").doc(newUserId).set({
        role: "CUSTOMER",
        accountStatus: "ACTIVE"
    });

    const created = await ensureReferralCode({}, { auth: { uid: newUserId } });
    const expectedCode = "DRP" + newUserId.toUpperCase();
    assert.equal(created.success, true);
    assert.equal(created.referralCode, expectedCode);

    const codeDocument = await db.collection("referralCodes").doc(expectedCode).get();
    assert.equal(codeDocument.data().userId, newUserId);

    const repeated = await ensureReferralCode({}, { auth: { uid: newUserId } });
    assert.equal(repeated.referralCode, expectedCode);

    await db.collection("users").doc(referrerId).set({
        role: "CUSTOMER",
        accountStatus: "ACTIVE"
    });
    await db.collection("referralCodes").doc(legacyCode).set({
        code: legacyCode,
        userId: referrerId
    });
    await db.collection("users").doc(legacyUserId).set({
        role: "CUSTOMER",
        accountStatus: "ACTIVE",
        referralCode: legacyCode
    });

    const migrated = await ensureReferralCode({}, { auth: { uid: legacyUserId } });
    assert.equal(migrated.referralCode, "DRP" + legacyUserId.toUpperCase());
    assert.equal(migrated.referredBy, referrerId);

    const migratedProfile = await db.collection("users").doc(legacyUserId).get();
    assert.equal(migratedProfile.data().referralCode, migrated.referralCode);
    assert.equal(migratedProfile.data().referredBy, referrerId);
    assert.equal(migratedProfile.data().referredByCode, legacyCode);
    const migratedReferral = await db.collection("referrals").doc(referrerId + "_" + legacyUserId).get();
    assert.equal(migratedReferral.exists, true);
    assert.equal(migratedReferral.data().referrerUserId, referrerId);
    assert.equal(migratedReferral.data().referredUserId, legacyUserId);

    await assert.rejects(
        ensureReferralCode({}, { auth: null }),
        /logged in/
    );

    console.log("PASS: every account receives a unique referral code");
    console.log("PASS: referral code initialization is idempotent");
    console.log("PASS: legacy inviter codes are migrated into referral attribution");
}

async function testDeliveryCompletionEarnings() {
    const partnerId = "rc_test_delivery_earning_partner";
    const deliveryId = "rc_test_delivery_earning";
    await db.collection("users").doc(partnerId).set({
        role: "WALKER",
        accountStatus: "ACTIVE"
    });
    await db.collection("wallets").doc(partnerId).set({
        userId: partnerId,
        availableBalance: 0,
        lifetimeEarned: 0
    });
    await db.collection("deliveries").doc(deliveryId).set({
        deliveryId,
        partnerId,
        status: "IN_TRANSIT",
        pickupVerified: true,
        deliveryVerified: true,
        paymentStatus: "PAID",
        payer: "SENDER",
        paymentMethod: "WALLET",
        paymentReference: "RC-DELIVERY-PAYMENT-001",
        customerPrice: 1000,
        tracking: { active: true }
    });

    const completed = await completeDelivery({
        deliveryId
    }, { auth: { uid: partnerId } });
    assert.equal(completed.success, true);
    assert.equal(completed.status, "DELIVERED");
    assert.equal(completed.partnerEarnings, 650);
    assert.equal(completed.walletBalance, 650);

    const wallet = await db.collection("wallets").doc(partnerId).get();
    assert.equal(wallet.data().availableBalance, 650);
    assert.equal(wallet.data().lifetimeEarned, 650);

    const earning = await db.collection("walletTransactions")
        .doc("PARTNER_EARNINGS-" + deliveryId).get();
    assert.equal(earning.exists, true);
    assert.equal(earning.data().amount, 650);
    assert.equal(earning.data().metadata.platformPercentage, 35);

    const repeated = await completeDelivery({
        deliveryId
    }, { auth: { uid: partnerId } });
    assert.equal(repeated.alreadyCompleted, true);

    await db.collection("users").doc("rc_test_other_delivery_partner").set({
        role: "WALKER",
        accountStatus: "ACTIVE"
    });
    await db.collection("wallets").doc("rc_test_other_delivery_partner").set({
        userId: "rc_test_other_delivery_partner",
        availableBalance: 0,
        lifetimeEarned: 0
    });
    await assert.rejects(
        completeDelivery({ deliveryId }, { auth: { uid: "rc_test_other_delivery_partner" } }),
        /not assigned/
    );

    console.log("PASS: delivery completion credits 65% partner earnings and records the 35% platform share");
    console.log("PASS: partner delivery earnings are recorded once under repeated completion");
}

async function testRideDriverTracking() {
    const driverId = "rc_test_ride_driver";
    const customerId = "rc_test_ride_tracking_customer";
    const tripId = "rc_test_ride_tracking_trip";
    const bookingId = "rc_test_ride_tracking_booking";
    const groupId = "TRACKING-GROUP";

    await db.collection("users").doc(driverId).set({
        role: "DRIVER",
        accountStatus: "ACTIVE",
        fullName: "Test Ride Driver"
    });

    await db.collection("trips").doc(tripId).set({
        status: "IN_PROGRESS",
        driverIds: [driverId],
        groups: [{
            groupId,
            driverId,
            driverName: "Test Ride Driver",
            vehicle: "Test Vehicle"
        }]
    });

    await db.collection("rideBookings").doc(bookingId).set({
        userId: customerId,
        customerId,
        tripId,
        groupId,
        driverId,
        driverName: "Test Ride Driver",
        vehicle: "Test Vehicle",
        status: "CONFIRMED",
        paymentStatus: "PAID"
    });

    const update = await updateRideDriverLocation({
        tripId,
        groupId,
        latitude: 8.133,
        longitude: 4.243,
        accuracy: 8
    }, { auth: { uid: driverId } });
    assert.equal(update.success, true);
    assert.equal(update.isLive, true);

    const customerView = await getRideDriverLocation({
        bookingId
    }, { auth: { uid: customerId } });
    assert.equal(customerView.trackingAvailable, true);
    assert.equal(customerView.isLive, true);
    assert.equal(customerView.latitude, 8.133);
    assert.equal(customerView.longitude, 4.243);
    assert.equal(customerView.driverName, "Test Ride Driver");

    await assert.rejects(
        getRideDriverLocation({ bookingId }, { auth: { uid: "rc_test_ride_tracking_attacker" } }),
        /another customer's ride tracking/
    );

    await db.collection("users").doc("rc_test_unassigned_driver").set({
        role: "DRIVER",
        accountStatus: "ACTIVE"
    });
    await assert.rejects(
        updateRideDriverLocation({
            tripId,
            groupId,
            latitude: 8.133,
            longitude: 4.243
        }, { auth: { uid: "rc_test_unassigned_driver" } }),
        /not the assigned driver/
    );

    await assert.rejects(
        updateRideDriverLocation({
            tripId,
            groupId,
            latitude: 91,
            longitude: 4.243
        }, { auth: { uid: driverId } }),
        /Valid GPS coordinates/
    );

    await stopRideDriverTracking({
        tripId,
        groupId
    }, { auth: { uid: driverId } });

    const stoppedView = await getRideDriverLocation({
        bookingId
    }, { auth: { uid: customerId } });
    assert.equal(stoppedView.isLive, false);
    assert.equal(stoppedView.latitude, null);

    console.log("PASS: only the assigned active driver can publish ride GPS coordinates");
    console.log("PASS: only the owning customer can retrieve their paid ride tracking");
    console.log("PASS: driver tracking can be stopped and stale coordinates are not shown as live");
}

async function testPartnerLocationSafety() {
    const partnerId = "rc_test_location_partner";
    const deliveryId = "rc_test_location_delivery";
    await db.collection("users").doc(partnerId).set({
        role: "WALKER",
        accountStatus: "ACTIVE"
    });
    await db.collection("deliveries").doc(deliveryId).set({
        deliveryId,
        partnerId,
        status: "IN_TRANSIT",
        tracking: { active: true, isLive: true }
    });

    const online = await updatePartnerLocation({
        online: true,
        available: true,
        latitude: 8.133,
        longitude: 4.243
    }, { auth: { uid: partnerId } });
    assert.equal(online.success, true);
    assert.equal(online.activeDelivery, true);
    assert.equal(online.available, false);

    await assert.rejects(
        updatePartnerLocation({
            online: false,
            deliveryId
        }, { auth: { uid: partnerId } }),
        /cannot go offline while you have an active delivery/
    );

    const stillOnline = await db.collection("partnerLocations").doc(partnerId).get();
    assert.equal(stillOnline.data().online, true);

    await db.collection("deliveries").doc(deliveryId).update({
        status: "DELIVERED"
    });
    const offline = await updatePartnerLocation({
        online: false,
        deliveryId
    }, { auth: { uid: partnerId } });
    assert.equal(offline.success, true);
    assert.equal((await db.collection("partnerLocations").doc(partnerId).get()).data().online, false);

    await db.collection("users").doc(partnerId).update({ suspended: true });
    await assert.rejects(
        updatePartnerLocation({
            online: true,
            latitude: 8.133,
            longitude: 4.243
        }, { auth: { uid: partnerId } }),
        /not currently eligible/
    );

    console.log("PASS: active delivery prevents a partner from going offline");
    console.log("PASS: partner can go offline after delivery completion");
    console.log("PASS: suspended partner cannot resume GPS updates");
}

async function testRideBookingIdempotency() {
    const tripId = "rc_test_ride_booking_trip";
    await db.collection("trips").doc(tripId).set({
        status: "AVAILABLE",
        fromCity: "Ogbomoso",
        toCity: "Ibadan",
        travelDate: "2026-12-20",
        date: "2026-12-20",
        travelDate: "2026-12-20",
        departureTime: "08:00",
        departureAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        fare: 1000,
        groups: [{
            groupId: "TEST-GROUP",
            gatheringPoint: "Test Park",
            vehicle: "Test Bus",
            capacity: 4,
            availableSeats: 4,
            bookedSeatNumbers: []
        }]
    });

    const bookingRequest = {
        checkoutRequestId: "ride-idempotency-request-1",
        tripId,
        groupId: "TEST-GROUP",
        passengerName: "Ride Test Passenger",
        passengerPhone: "08000000001",
        seats: 2
    };

    const first = await createRideBooking(bookingRequest, {
        auth: { uid: "rc_test_ride_customer_a" }
    });
    assert.equal(first.success, true);
    assert.equal(first.assignedSeatNumbers.length, 2);
    assert.equal(first.reused, undefined);

    const repeated = await createRideBooking(bookingRequest, {
        auth: { uid: "rc_test_ride_customer_a" }
    });
    assert.equal(repeated.success, true);
    assert.equal(repeated.bookingId, first.bookingId);
    assert.equal(repeated.reused, true);
    assert.deepEqual(repeated.assignedSeatNumbers, first.assignedSeatNumbers);

    const reservation = await reserveRideForPayOnDeparture({
        bookingId: first.bookingId
    }, { auth: { uid: "rc_test_ride_customer_a" } });
    assert.equal(reservation.success, true);
    assert.equal(reservation.status, "RESERVED");
    assert.equal(reservation.paymentStatus, "UNPAID");
    assert.equal(reservation.paymentMethod, "PAY_ON_DEPARTURE");

    const repeatedReservation = await reserveRideForPayOnDeparture({
        bookingId: first.bookingId
    }, { auth: { uid: "rc_test_ride_customer_a" } });
    assert.equal(repeatedReservation.alreadyReserved, true);

    const retryAfterReservation = await createRideBooking(bookingRequest, {
        auth: { uid: "rc_test_ride_customer_a" }
    });
    assert.equal(retryAfterReservation.bookingId, first.bookingId);
    assert.equal(retryAfterReservation.reused, true);

    const reservedBooking = await db.collection("rideBookings").doc(first.bookingId).get();
    assert.equal(reservedBooking.data().status, "RESERVED");
    assert.equal(reservedBooking.data().paymentMethod, "PAY_ON_DEPARTURE");

    const secondCustomer = await createRideBooking({
        ...bookingRequest,
        passengerName: "Second Test Passenger",
        passengerPhone: "08000000002",
        seats: 1
    }, { auth: { uid: "rc_test_ride_customer_b" } });
    assert.equal(secondCustomer.success, true);
    assert.equal(secondCustomer.bookingId === first.bookingId, false);
    assert.equal(
        first.assignedSeatNumbers.includes(secondCustomer.assignedSeatNumbers[0]),
        false,
        "A different customer must not receive a seat held by the first booking."
    );

    const firstBooking = await db.collection("rideBookings").doc(first.bookingId).get();
    assert.equal(firstBooking.data().checkoutRequestId, bookingRequest.checkoutRequestId);
    assert.equal(firstBooking.data().status, "RESERVED");

    await assert.rejects(
        cancelRideBooking({ bookingId: first.bookingId }, {
            auth: { uid: "rc_test_ride_customer_b" }
        }),
        /cannot cancel another customer's ride booking/
    );

    const cancellation = await cancelRideBooking({
        bookingId: first.bookingId
    }, { auth: { uid: "rc_test_ride_customer_a" } });
    assert.equal(cancellation.success, true);
    assert.equal(cancellation.alreadyCancelled, false);

    const repeatedCancellation = await cancelRideBooking({
        bookingId: first.bookingId
    }, { auth: { uid: "rc_test_ride_customer_a" } });
    assert.equal(repeatedCancellation.alreadyCancelled, true);

    const cancelledBooking = await db.collection("rideBookings").doc(first.bookingId).get();
    assert.equal(cancelledBooking.data().status, "CANCELLED");
    assert.equal((await db.collection("rideSeatHolds").doc(
        encodeURIComponent(tripId) + "__" + encodeURIComponent("TEST-GROUP") + "__1"
    ).get()).exists, false);
    assert.equal((await db.collection("rideSeatHolds").doc(
        encodeURIComponent(tripId) + "__" + encodeURIComponent("TEST-GROUP") + "__2"
    ).get()).exists, false);

    const thirdCustomer = await createRideBooking({
        ...bookingRequest,
        checkoutRequestId: "ride-idempotency-request-3",
        passengerName: "Third Test Passenger",
        passengerPhone: "08000000003",
        seats: 1
    }, { auth: { uid: "rc_test_ride_customer_c" } });
    assert.equal(thirdCustomer.success, true);
    assert.ok([1, 2].includes(thirdCustomer.assignedSeatNumbers[0]));

    console.log("PASS: repeated ride booking submission returns the same active booking");
    console.log("PASS: request idempotency is scoped to the authenticated customer");
    console.log("PASS: separate customers receive distinct temporary seat holds");
    console.log("PASS: Pay on Departure converts active seat holds into trip-long reservations idempotently");
    console.log("PASS: customers can cancel unpaid reservations, release held seats and safely retry cancellation");
    console.log("PASS: customers cannot cancel another user's ride reservation");
}

async function testMarketplaceLifecycle() {
    const customerId = "rc_test_marketplace_customer";
    const vendorId = "rc_test_marketplace_vendor";
    const productId = "rc_test_marketplace_product";
    const walletRef = db.collection("wallets").doc(customerId);
    const productRef = db.collection("products").doc(productId);

    await db.collection("users").doc(customerId).set({ role: "CUSTOMER" });
    await db.collection("users").doc(vendorId).set({
        role: "VENDOR",
        accountStatus: "ACTIVE"
    });
    await db.collection("vendors").doc(vendorId).set({
        status: "APPROVED",
        businessName: "Integration Test Vendor"
    });
    await productRef.set({
        name: "Test Product",
        vendorId,
        vendorPrice: 1000,
        stockQuantity: 5,
        status: "APPROVED"
    });
    await walletRef.set({ availableBalance: 5000 });

    const createOrder = checkoutRequestId => marketplaceOrders.createMarketplaceOrder({
        customerName: "Test Customer",
        customerPhone: "08000000000",
        customerEmail: "customer@example.com",
        deliveryAddress: {
            address: "Test Street",
            city: "Ogbomoso",
            state: "Oyo"
        },
        checkoutRequestId,
        paymentMethod: "WALLET",
        items: [{ productId, quantity: 2 }]
    }, { auth: { uid: customerId } });

    const firstOrder = await createOrder("marketplace-lifecycle-first");
    assert.equal(firstOrder.total, 2100);
    assert.equal(firstOrder.paymentStatus, "UNPAID");
    const createdOrder = await db.collection("marketplaceOrders").doc(firstOrder.orderId).get();
    assert.equal(createdOrder.data().deliveryFee, 0);
    assert.equal(createdOrder.data().deliveryFeeIncluded, false);
    assert.equal(createdOrder.data().deliveryFeeStatus, "QUOTE_REQUIRED");
    assert.equal(
        (await productRef.get()).data().stockQuantity,
        5,
        "Stock must not be deducted before wallet payment succeeds."
    );

    const payment = {
        paymentType: "MARKETPLACE",
        amount: firstOrder.total,
        reference: "rc-marketplace-payment-reference",
        orderId: firstOrder.orderId,
        item: "Marketplace Integration Test"
    };
    await payWithWallet(payment, { auth: { uid: customerId } });

    const paidOrder = await db.collection("marketplaceOrders").doc(firstOrder.orderId).get();
    assert.equal(paidOrder.data().paymentStatus, "PAID");
    assert.equal(paidOrder.data().status, "PENDING");
    assert.equal((await productRef.get()).data().stockQuantity, 3);
    assert.equal((await walletRef.get()).data().availableBalance, 2900);

    const repeatedPayment = await payWithWallet(payment, { auth: { uid: customerId } });
    assert.equal(repeatedPayment.success, true);
    assert.equal((await walletRef.get()).data().availableBalance, 2900);
    assert.equal((await productRef.get()).data().stockQuantity, 3);

    const secondOrder = await createOrder("marketplace-lifecycle-second");
    await assert.rejects(
        payWithWallet({
            ...payment,
            orderId: secondOrder.orderId
        }, { auth: { uid: customerId } }),
        /already been used for a different payment/
    );

    await marketplaceOrders.updateMarketplaceOrderStatus({
        orderId: firstOrder.orderId,
        status: "CANCELLED",
        reason: "Integration test cancellation"
    }, { auth: { uid: customerId } });

    const cancelledOrder = await db.collection("marketplaceOrders").doc(firstOrder.orderId).get();
    assert.equal(cancelledOrder.data().status, "CANCELLED");
    assert.equal(cancelledOrder.data().paymentStatus, "REFUNDED");
    assert.equal((await productRef.get()).data().stockQuantity, 5);
    assert.equal((await walletRef.get()).data().availableBalance, 5000);

    console.log("PASS: marketplace checkout creates an unpaid order without prematurely deducting stock");
    console.log("PASS: wallet payment atomically debits the wallet, marks the order paid and reserves stock");
    console.log("PASS: repeated payment is idempotent and does not double-debit or double-deduct stock");
    console.log("PASS: reusing a payment reference for another order is rejected");
    console.log("PASS: customer cancellation refunds the wallet and restores reserved stock exactly once");

    const completedOrder = await createOrder("marketplace-lifecycle-completed");
    await payWithWallet({
        paymentType: "MARKETPLACE",
        amount: completedOrder.total,
        reference: "rc-marketplace-completed-payment",
        orderId: completedOrder.orderId,
        item: "Marketplace Completion Test"
    }, { auth: { uid: customerId } });

    await assert.rejects(
        marketplaceOrders.updateMarketplaceOrderStatus({
            orderId: completedOrder.orderId,
            status: "ACCEPTED"
        }, { auth: { uid: customerId } }),
        /Only the assigned vendor|not allowed/
    );

    await db.collection("users").doc(vendorId).update({ role: "CUSTOMER" });
    await assert.rejects(
        marketplaceOrders.updateMarketplaceOrderStatus({
            orderId: completedOrder.orderId,
            status: "ACCEPTED"
        }, { auth: { uid: vendorId } }),
        /not allowed/
    );
    await db.collection("users").doc(vendorId).update({ role: "VENDOR" });

    await db.collection("vendors").doc(vendorId).update({ status: "SUSPENDED" });
    await assert.rejects(
        marketplaceOrders.updateMarketplaceOrderStatus({
            orderId: completedOrder.orderId,
            status: "ACCEPTED"
        }, { auth: { uid: vendorId } }),
        /not allowed/
    );
    await db.collection("vendors").doc(vendorId).update({ status: "APPROVED" });

    for (const status of [
        "ACCEPTED",
        "PROCESSING",
        "READY_FOR_PICKUP",
        "OUT_FOR_DELIVERY",
        "COMPLETED"
    ]) {
        await marketplaceOrders.updateMarketplaceOrderStatus({
            orderId: completedOrder.orderId,
            status
        }, { auth: { uid: vendorId } });
    }

    const earning = await db.collection("vendorEarnings").doc(completedOrder.orderId).get();
    assert.equal(earning.exists, true);
    assert.equal(earning.data().vendorId, vendorId);
    assert.equal(earning.data().vendorGross, 2000);
    assert.equal(earning.data().platformFee, 100);
    assert.equal(earning.data().status, "PENDING_SETTLEMENT");
    assert.equal(earning.data().settlementStatus, "PENDING");

    console.log("PASS: vendor earnings are recorded once after completed fulfilment, separate from Dreypella's platform fee");

    const adminId = "rc_test_marketplace_admin";
    await db.collection("users").doc(adminId).set({ role: "ADMIN" });

    await assert.rejects(
        marketplaceOrders.recordVendorSettlement({
            earningId: completedOrder.orderId,
            amount: 2000,
            bankTransferReference: "RC-SETTLEMENT-001"
        }, { auth: { uid: customerId } }),
        /Only administrators/
    );

    await assert.rejects(
        marketplaceOrders.recordVendorSettlement({
            earningId: completedOrder.orderId,
            amount: 1999,
            bankTransferReference: "RC-SETTLEMENT-001"
        }, { auth: { uid: adminId } }),
        /exactly match/
    );

    const settlement = await marketplaceOrders.recordVendorSettlement({
        earningId: completedOrder.orderId,
        amount: 2000,
        bankTransferReference: "RC-SETTLEMENT-001"
    }, { auth: { uid: adminId } });
    assert.equal(settlement.success, true);
    assert.equal(settlement.alreadyProcessed, false);

    const repeatedSettlement = await marketplaceOrders.recordVendorSettlement({
        earningId: completedOrder.orderId,
        amount: 2000,
        bankTransferReference: "RC-SETTLEMENT-001"
    }, { auth: { uid: adminId } });
    assert.equal(repeatedSettlement.alreadyProcessed, true);

    const settledEarning = await db.collection("vendorEarnings").doc(completedOrder.orderId).get();
    assert.equal(settledEarning.data().status, "SETTLED");
    assert.equal(settledEarning.data().settlementStatus, "PAID");

    await db.collection("vendorEarnings").doc("rc_test_second_vendor_earning").set({
        earningId: "rc_test_second_vendor_earning",
        vendorId,
        orderId: "rc_test_second_order",
        vendorGross: 500,
        platformFee: 25,
        status: "PENDING_SETTLEMENT",
        settlementStatus: "PENDING"
    });

    await assert.rejects(
        marketplaceOrders.recordVendorSettlement({
            earningId: "rc_test_second_vendor_earning",
            amount: 500,
            bankTransferReference: "RC-SETTLEMENT-001"
        }, { auth: { uid: adminId } }),
        /already been used/
    );

    console.log("PASS: only administrators can record vendor settlements");
    console.log("PASS: settlement amount must match vendor earnings exactly");
    console.log("PASS: repeated settlement recording is idempotent");
    console.log("PASS: bank transfer references cannot be reused for another vendor settlement");
}

async function main() {
    const adminId = "rc_test_admin";
    const customerA = "rc_test_customer_a";
    const customerB = "rc_test_customer_b";
    const customerC = "rc_test_customer_c";
    const otherCustomer = "rc_test_other";
    const requestIds = [
        "rc_test_request_a",
        "rc_test_request_b",
        "rc_test_request_c"
    ];

    await db.collection("users").doc(adminId).set({ role: "ADMIN" });
    for (const uid of [customerA, customerB, customerC, otherCustomer]) {
        await db.collection("users").doc(uid).set({ role: "CUSTOMER" });
    }

    const records = [
        { userId: customerA, travelDate: "2026-10-20" },
        { userId: customerB, travelDate: "2026-10-21" },
        { userId: customerC, travelDate: "2026-10-22" }
    ];

    for (let i = 0; i < requestIds.length; i++) {
        await db.collection("rideBookings").doc(requestIds[i]).set({
            ...records[i],
            requestType: "CUSTOM_REQUEST",
            status: "REQUESTED",
            tripId: null,
            consolidationStatus: "NONE",
            fromCity: "Ogbomoso",
            toCity: "Lagos"
        });
    }

    const proposal = await api.proposeRideConsolidation({
        requestIds,
        proposedTripDate: "2026-10-21",
        proposedTripTime: "10:00"
    }, { auth: { uid: adminId } });

    assert.equal(proposal.success, true);
    console.log("PASS: admin proposes consolidation");

    await assert.rejects(
        api.respondToRideConsolidation({
            requestId: requestIds[0],
            response: "ACCEPTED"
        }, { auth: { uid: otherCustomer } }),
        error => error.code === "permission-denied"
    );
    console.log("PASS: unrelated customer is denied");

    await api.respondToRideConsolidation({
        requestId: requestIds[0],
        response: "ACCEPTED"
    }, { auth: { uid: customerA } });

    assert.equal(
        (await db.collection("rideBookings").doc(requestIds[0]).get())
            .data().consolidationStatus,
        "ACCEPTED"
    );
    console.log("PASS: request owner can accept");

    const decline = await api.respondToRideConsolidation({
        requestId: requestIds[1],
        response: "DECLINED"
    }, { auth: { uid: customerB } });

    assert.equal(decline.success, true);
    assert.equal(decline.response, "DECLINED");
    assert.equal(decline.consolidationDissolved, false);

    const declinedRequest = await db.collection("rideBookings")
        .doc(requestIds[1]).get();
    assert.equal(declinedRequest.data().status, "REQUESTED");
    assert.equal(declinedRequest.data().tripId, null);
    assert.equal(declinedRequest.data().consolidationStatus, "NONE");
    assert.equal(declinedRequest.data().consolidationGroupId, null);
    assert.equal(declinedRequest.data().lastConsolidationResponse, "DECLINED");

    const acceptedRequest = await db.collection("rideBookings")
        .doc(requestIds[0]).get();
    assert.equal(acceptedRequest.data().consolidationStatus, "ACCEPTED");
    assert.equal(acceptedRequest.data().consolidationGroupId, proposal.consolidationGroupId);

    const pendingRequest = await db.collection("rideBookings")
        .doc(requestIds[2]).get();
    assert.equal(pendingRequest.data().status, "REQUESTED");
    assert.equal(pendingRequest.data().tripId, null);
    assert.equal(pendingRequest.data().consolidationStatus, "PROPOSED");
    assert.equal(pendingRequest.data().consolidationGroupId, proposal.consolidationGroupId);

    for (const requestId of requestIds) {
        const snap = await db.collection("rideBookings").doc(requestId).get();
        assert.equal(snap.data().status, "REQUESTED");
        assert.equal(snap.data().tripId, null);
    }

    const declinedNotice = await db.collection("notifications")
        .doc(proposal.consolidationGroupId + "__" + requestIds[1]).get();
    assert.equal(declinedNotice.exists, true);
    assert.equal(declinedNotice.data().read, true);

    const pendingNotice = await db.collection("notifications")
        .doc(proposal.consolidationGroupId + "__" + requestIds[2]).get();
    assert.equal(pendingNotice.exists, true);
    assert.equal(pendingNotice.data().read, false);

    const acceptedNotice = await db.collection("notifications")
        .doc(proposal.consolidationGroupId + "__" + requestIds[0]).get();
    assert.equal(acceptedNotice.exists, true);
    assert.equal(acceptedNotice.data().read, false);

    for (const requestId of requestIds) {
        const dissolutionNotice = await db.collection("notifications")
            .doc(proposal.consolidationGroupId + "__DISSOLVED__" + requestId).get();
        assert.equal(dissolutionNotice.exists, false);
    }

    await api.respondToRideConsolidation({
        requestId: requestIds[2],
        response: "ACCEPTED"
    }, { auth: { uid: customerC } });

    const customerCAfterResponse = await db.collection("rideBookings")
        .doc(requestIds[2]).get();
    assert.equal(customerCAfterResponse.data().consolidationStatus, "ACCEPTED");
    assert.equal(
        customerCAfterResponse.data().consolidationGroupId,
        proposal.consolidationGroupId
    );

    console.log("PASS: declining customer alone is removed from the proposal");
    console.log("PASS: accepted customer's state remains unchanged");
    console.log("PASS: remaining customer can accept after another customer declines");
    console.log("PASS: only the declining customer's proposal notification is marked read");
    console.log("PASS: no group-dissolution notifications are created");
    await testReferralCodeInitialization();
    await testDeliveryCompletionEarnings();
    await testRideDriverTracking();
    await testPartnerLocationSafety();
    await testRideBookingIdempotency();
    await testMarketplaceLifecycle();

    console.log("ALL INTEGRATION CHECKS PASSED");
}

main()
    .then(() => process.exit(0))
    .catch(error => {
        console.error("INTEGRATION TEST FAILED:", error);
        process.exit(1);
    });
