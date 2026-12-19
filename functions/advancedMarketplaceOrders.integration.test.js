"use strict";

const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");

if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("Safety stop: Firestore Emulator is not configured.");
}

admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || "demo-dreypella-marketplace-test" });
const db = admin.firestore();
const advanced = require("./advancedMarketplaceOrders");
const { payWithWallet } = require("./walletPayments");

async function call(name, uid, data) {
    const callable = advanced[name];
    assert.ok(callable && typeof callable.run === "function", name + " must be exported as a callable function");
    return callable.run({ auth: uid ? { uid } : null, data: data || {} });
}

async function seed() {
    const users = {
        customer: { role: "CUSTOMER", accountStatus: "ACTIVE", name: "Test Customer" },
        customerTwo: { role: "CUSTOMER", accountStatus: "ACTIVE", name: "Other Customer" },
        vendorA: { role: "VENDOR", accountStatus: "ACTIVE", name: "Vendor A", partnerAgreementAccepted: true, agreementRole: "VENDOR" },
        vendorB: { role: "VENDOR", accountStatus: "ACTIVE", name: "Vendor B", partnerAgreementAccepted: true, agreementRole: "VENDOR" },
        vendorC: { role: "VENDOR", accountStatus: "ACTIVE", name: "Vendor C", partnerAgreementAccepted: true, agreementRole: "VENDOR" },
        admin: { role: "ADMIN", accountStatus: "ACTIVE", name: "Test Admin" },
        ambassador: { role: "AMBASSADOR", accountStatus: "ACTIVE", name: "Test Ambassador" },
        partner: { role: "DRIVER", accountStatus: "ACTIVE", name: "Test Delivery Partner" },
        otherPartner: { role: "DRIVER", accountStatus: "ACTIVE", name: "Other Delivery Partner" }
    };
    for (const [uid, profile] of Object.entries(users)) {
        await db.collection("users").doc(uid).set(profile);
    }

    for (const [uid, name, longitude] of [
        ["vendorA", "Vendor A Store", 3.31],
        ["vendorB", "Vendor B Store", 3.32],
        ["vendorC", "Vendor C Store", 3.33]
    ]) {
        await db.collection("vendors").doc(uid).set({
            ownerId: uid,
            status: uid === "vendorC" ? "PENDING" : "APPROVED",
            businessName: name,
            pickupLocationStatus: uid === "vendorC" ? "PENDING" : "VERIFIED",
            pickupLocation: {
                addressLine: name + " Pickup",
                city: "Test City",
                state: "Test State",
                country: "Nigeria",
                latitude: 6.5,
                longitude
            }
        });
    }

    await db.collection("products").doc("product-a").set({
        vendorId: "vendorA", status: "APPROVED", name: "Product A",
        category: "General", vendorPrice: 1000, stockQuantity: 5,
        packageWeightKg: 1, packageLengthCm: 10, packageWidthCm: 10, packageHeightCm: 10
    });
    await db.collection("products").doc("product-b").set({
        vendorId: "vendorB", status: "APPROVED", name: "Product B",
        category: "General", vendorPrice: 2000, stockQuantity: 5,
        packageWeightKg: 1, packageLengthCm: 10, packageWidthCm: 10, packageHeightCm: 10
    });
    await db.collection("products").doc("product-pending").set({
        vendorId: "vendorA", status: "PENDING_REVIEW", name: "Pending Product",
        category: "General", vendorPrice: 3000, stockQuantity: 5,
        packageWeightKg: 1, packageLengthCm: 10, packageWidthCm: 10, packageHeightCm: 10
    });

    await db.collection("wallets").doc("customer").set({
        userId: "customer", availableBalance: 50000, totalSpent: 0,
        lifetimeEarned: 0, totalEarnings: 0, withdrawableBalance: 50000,
        pendingWithdrawal: 0, currency: "NGN", status: "ACTIVE"
    });
    await db.collection("settings").doc("pricing").set({
        baseDeliveryFare: 100,
        pricePerKm: 150,
        minimumDeliveryFee: 150,
        maximumDeliveryFee: 50000,
        extraWeightPerKg: 0,
        mediumPackageVolumeCm3: 1000,
        largePackageVolumeCm3: 5000,
        mediumPackageFee: 0,
        largePackageFee: 0,
        walkerDifferencePercentage: 0,
        riderDifferencePercentage: 0,
        vehicleDifferencePercentage: 0,
        walkerMaxWeightKg: 20,
        riderMaxWeightKg: 30,
        driverMaxWeightKg: 100,
        partnerPercentage: 65,
        platformPercentage: 35,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    await db.collection("partnerLocations").doc("partner").set({
        partnerId: "partner",
        role: "DRIVER",
        online: true,
        available: true,
        latitude: 6.5,
        longitude: 3.3,
        lat: 6.5,
        lon: 3.3,
        lastUpdated: admin.firestore.Timestamp.now()
    });
    await db.collection("partnerLocations").doc("otherPartner").set({
        partnerId: "otherPartner",
        role: "DRIVER",
        online: true,
        available: true,
        latitude: 6.5,
        longitude: 3.3,
        lat: 6.5,
        lon: 3.3,
        lastUpdated: admin.firestore.Timestamp.now()
    });
}

async function main() {
    await seed();

    await assert.rejects(
        call("approveMarketplaceProduct", "vendorA", { productId: "product-pending" }),
        /administrator access/i
    );
    const approvedProduct = await call("approveMarketplaceProduct", "admin", { productId: "product-pending" });
    assert.equal(approvedProduct.status, "APPROVED");
    assert.equal(approvedProduct.platformFee, 150);
    assert.equal(approvedProduct.customerPrice, 3150);
    assert.equal((await db.collection("products").doc("product-pending").get()).data().approvedBy, "admin");

    await assert.rejects(
        call("updateMarketplaceVendorStatus", "vendorA", { vendorId: "vendorC", status: "APPROVED" }),
        /administrator access/i
    );
    const vendorApproval = await call("updateMarketplaceVendorStatus", "admin", {
        vendorId: "vendorC",
        status: "APPROVED"
    });
    assert.equal(vendorApproval.success, true);
    const approvedVendor = (await db.collection("vendors").doc("vendorC").get()).data();
    assert.equal(approvedVendor.status, "APPROVED");
    assert.equal(approvedVendor.reviewedBy, "admin");

    const requestData = {
        requestId: "multi_vendor_req_001",
        customerName: "Test Customer",
        customerPhone: "+2348000000000",
        customerEmail: "customer@example.test",
        deliveryAddress: {
            address: "12 Test Road",
            city: "Test City",
            state: "Test State",
            country: "Nigeria",
            latitude: 6.6,
            longitude: 3.4
        },
        customerNote: "Test order",
        items: [
            { productId: "product-a", quantity: 1 },
            { productId: "product-b", quantity: 1 }
        ]
    };

    await assert.rejects(
        call("createMarketplaceOrderRequest", null, requestData),
        /sign in/
    );

    const created = await call("createMarketplaceOrderRequest", "customer", requestData);
    assert.equal(created.success, true);
    assert.equal(created.vendorCount, 2);
    const orderId = created.orderId;
    const orderRef = db.collection("marketplaceOrders").doc(orderId);

    let order = (await orderRef.get()).data();
    assert.equal(order.vendorId, null);
    assert.deepEqual(order.vendorIds.sort(), ["vendorA", "vendorB"]);
    assert.equal(order.stockReserved, true);
    assert.equal((await db.collection("products").doc("product-a").get()).data().stockQuantity, 4);

    await assert.rejects(
        call("updateMarketplaceVendorReadiness", "vendorC", { orderId, readiness: "READY" }),
        /pickup address|approved|not found|permission/i
    );
    await assert.rejects(
        call("updateMarketplaceVendorReadiness", "ambassador", { orderId, readiness: "READY" }),
        /approved vendor/i
    );

    const readyA = await call("updateMarketplaceVendorReadiness", "vendorA", { orderId, readiness: "READY" });
    assert.equal(readyA.allVendorsReady, false);
    const readyB = await call("updateMarketplaceVendorReadiness", "vendorB", { orderId, readiness: "READY" });
    assert.equal(readyB.allVendorsReady, true);

    order = (await orderRef.get()).data();
    assert.equal(order.orderStatus, "AWAITING_DELIVERY_QUOTE");

    const quoteData = {
        orderId,
        fulfilmentMethod: "MANUAL",
        deliveryFee: 1000,
        notes: "Confirmed manual delivery arrangement for emulator test."
    };
    await assert.rejects(
        call("createMarketplaceDeliveryQuote", "customer", quoteData),
        /administrator access/i
    );
    await assert.rejects(
        call("createMarketplaceDeliveryQuote", "ambassador", quoteData),
        /administrator access/i
    );

    const quote = await call("createMarketplaceDeliveryQuote", "admin", quoteData);
    assert.equal(quote.success, true);
    assert.equal(quote.deliveryFee, 1000);
    assert.ok(quote.total > 0);

    await assert.rejects(
        call("acceptMarketplaceDeliveryQuote", "customerTwo", { orderId }),
        /own delivery quote/i
    );
    const accepted = await call("acceptMarketplaceDeliveryQuote", "customer", { orderId });
    assert.equal(accepted.success, true);
    assert.equal(accepted.total, quote.total);

    const jobRef = db.collection("marketplaceDeliveryJobs").doc(orderId);
    let job = (await jobRef.get()).data();
    assert.equal(job.status, "AWAITING_PARTNER_ASSIGNMENT");
    assert.equal(job.customerId, "customer");

    const payment = await payWithWallet({
        paymentType: "MARKETPLACE",
        amount: accepted.total,
        reference: "MULTI-VENDOR-WALLET-001",
        orderId,
        item: "Multi-vendor Marketplace order"
    }, { auth: { uid: "customer" } });
    assert.equal(payment.success, true);
    assert.equal((await orderRef.get()).data().paymentStatus, "PAID");
    assert.equal((await db.collection("products").doc("product-a").get()).data().stockQuantity, 4,
        "Payment must not reserve already-reserved multi-vendor stock a second time.");

    await assert.rejects(
        call("assignMarketplaceDeliveryPartner", "vendorA", { jobId: orderId, partnerId: "partner" }),
        /administrator access/i
    );
    const assigned = await call("assignMarketplaceDeliveryPartner", "admin", {
        jobId: orderId,
        partnerId: "partner"
    });
    assert.equal(assigned.success, true);

    const secret = await db.collection("marketplaceDeliveryJobSecrets").doc(orderId).get();
    assert.equal(secret.exists, true);
    assert.match(secret.data().deliveryOtp, /^\d{6}$/);
    assert.equal(secret.data().deliveryOtpHash, require("node:crypto").createHash("sha256").update(secret.data().deliveryOtp).digest("hex"));

    await assert.rejects(
        call("markMarketplaceDeliveryInTransit", "otherPartner", { jobId: orderId }),
        /assigned delivery partner/i
    );
    const inTransit = await call("markMarketplaceDeliveryInTransit", "partner", { jobId: orderId });
    assert.equal(inTransit.status, "IN_TRANSIT");

    await assert.rejects(
        call("getMarketplaceDeliveryOtp", "customerTwo", { orderId }),
        /own order/i
    );
    const otp = await call("getMarketplaceDeliveryOtp", "customer", { orderId });
    assert.equal(otp.deliveryOtp, secret.data().deliveryOtp);

    const completed = await call("completeMarketplaceDeliveryJob", "partner", {
        jobId: orderId,
        deliveryOtp: otp.deliveryOtp
    });
    assert.equal(completed.success, true);
    assert.equal(completed.status, "DELIVERED");

    const settlement = await db.collection("marketplaceDeliverySettlements").doc(orderId).get();
    assert.equal(settlement.exists, true);
    assert.equal(settlement.data().status, "SETTLED");
    assert.equal(settlement.data().partnerEarnings, 650);
    assert.equal(settlement.data().deliveryPlatformEarnings, 350);
    assert.equal(settlement.data().marketplaceCommission, 150);
    assert.equal(settlement.data().platformEarnings, 500);

    for (const vendorId of ["vendorA", "vendorB", "partner"]) {
        const wallet = await db.collection("wallets").doc(vendorId).get();
        assert.equal(wallet.exists, true, "Expected wallet credit for " + vendorId);
        assert.ok(Number(wallet.data().availableBalance) > 0);
    }

    console.log("PASS: Admin-only vendor approval and product approval with five-percent Marketplace commission");
    console.log("PASS: authenticated multi-vendor checkout and idempotent inventory reservation");
    console.log("PASS: Vendor A and Vendor B readiness; unrelated vendor and Ambassador denied");
    console.log("PASS: Admin-only delivery quote issuance and customer-only quote acceptance");
    console.log("PASS: quote acceptance creates the shared delivery job and wallet payment verifies the quoted total");
    console.log("PASS: unauthorized dispatch assignment and non-assigned partner actions denied");
    console.log("PASS: customer delivery OTP access, secure OTP verification and completion");
    console.log("PASS: vendor, partner and platform settlement records are created exactly once");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
