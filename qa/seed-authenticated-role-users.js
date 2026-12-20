"use strict";

const admin = require("../functions/firebase-admin-compat");

const projectId = process.env.GCLOUD_PROJECT || "dreypella-ride-4";
admin.initializeApp({ projectId });

const auth = admin.auth();
const db = admin.firestore();
const password = process.env.QA_TEST_PASSWORD;

const accounts = [
    { uid: "qa-customer", email: "qa.customer@example.com", role: "CUSTOMER", name: "QA Customer" },
    { uid: "qa-vendor", email: "qa.vendor@dreypella.test", role: "VENDOR", name: "QA Vendor" },
    { uid: "qa-ambassador", email: "qa.ambassador@dreypella.test", role: "AMBASSADOR", name: "QA Ambassador" },
    { uid: "qa-admin", email: "qa.admin@dreypella.test", role: "ADMIN", name: "QA Admin" },
    { uid: "qa-partner", email: "qa.partner@dreypella.test", role: "RIDER", name: "QA Delivery Partner" }
];

async function ensureAuthUser(account) {
    try {
        await auth.getUser(account.uid);
        await auth.updateUser(account.uid, {
            email: account.email,
            password,
            emailVerified: true,
            displayName: account.name
        });
    } catch (error) {
        if (error.code !== "auth/user-not-found") throw error;
        await auth.createUser({
            uid: account.uid,
            email: account.email,
            password,
            emailVerified: true,
            displayName: account.name
        });
    }
}

async function main() {
    for (const account of accounts) {
        await ensureAuthUser(account);
        await db.collection("users").doc(account.uid).set({
            uid: account.uid,
            email: account.email,
            emailVerified: true,
            role: account.role,
            accountStatus: "ACTIVE",
            name: account.name,
            phone: "2348000000" + String(accounts.indexOf(account)).padStart(2, "0"),
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
    }

    await db.collection("admins").doc("qa-admin").set({
        uid: "qa-admin",
        role: "ADMIN",
        status: "ACTIVE"
    }, { merge: true });

    await db.collection("vendors").doc("qa-vendor").set({
        ownerId: "qa-vendor",
        status: "APPROVED",
        businessName: "QA General Store",
        pickupLocationStatus: "VERIFIED",
        pickupLocation: {
            addressLine: "1 Test Road",
            city: "Test City",
            state: "Lagos",
            country: "Nigeria",
            latitude: 6.5,
            longitude: 3.3
        }
    }, { merge: true });

    await db.collection("partnerLocations").doc("qa-partner").set({
        partnerId: "qa-partner",
        role: "RIDER",
        online: true,
        available: true,
        latitude: 6.5,
        longitude: 3.3,
        lastUpdated: admin.firestore.Timestamp.now()
    }, { merge: true });

    await db.collection("settings").doc("pricing").set({
        baseDeliveryFare: 100,
        pricePerKm: 150,
        minimumDeliveryFee: 150,
        maximumDeliveryFee: 50000,
        extraWeightPerKg: 0,
        mediumPackageFee: 0,
        largePackageFee: 0,
        walkerDifferencePercentage: 0,
        bicyclistDifferencePercentage: 0,
        riderDifferencePercentage: 0,
        vehicleDifferencePercentage: 0,
        partnerPercentage: 65,
        platformPercentage: 35
    }, { merge: true });

    await db.collection("products").doc("qa-marketplace-product").set({
        vendorId: "qa-vendor",
        status: "APPROVED",
        name: "QA Marketplace Product",
        category: "General",
        vendorPrice: 1000,
        stockQuantity: 5
    }, { merge: true });

    await db.collection("wallets").doc("qa-customer").set({
        userId: "qa-customer",
        availableBalance: 50000,
        totalSpent: 0,
        totalEarnings: 0,
        withdrawableBalance: 50000,
        pendingWithdrawal: 0,
        currency: "NGN",
        status: "ACTIVE"
    }, { merge: true });

    console.log("Seeded authenticated Customer, Vendor, Ambassador, Admin and delivery Partner accounts in Firebase emulators.");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
