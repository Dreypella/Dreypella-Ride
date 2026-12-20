"use strict";

const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");

if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("Safety stop: Firestore Emulator is not configured.");
}

admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || "demo-dreypella-whatsapp-test" });
const db = admin.firestore();
const {
    createWhatsAppDeliveryRequest,
    acceptWhatsAppDeliveryQuote,
    whatsappCustomerId,
    encryptSensitiveValue,
    decryptSensitiveValue,
    isLocalRoute
} = require("./whatsappDeliveryAdapter");

async function main() {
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
        vehicleDifferencePercentage: 0
    });

    const originalFetch = global.fetch;
    global.fetch = async () => ({
        ok: true,
        json: async () => ({
            code: "Ok",
            routes: [{ distance: 12000, duration: 1800 }]
        })
    });

    try {
        const phone = "2348012345678";
        const appSecret = "test-whatsapp-app-secret";
        const input = {
            customerPhone: phone,
            conversationId: "private-conversation-key",
            idempotencyKey: "wamid.test-whatsapp-create-001",
            customerName: "WhatsApp Customer",
            senderEmail: "",
            recipientName: "Recipient",
            recipientPhone: "2348098765432",
            recipientEmail: "recipient@example.test",
            pickup: {
                latitude: 6.5, longitude: 3.3, address: "Pickup Road",
                city: "Ikeja", state: "Lagos", countryCode: "ng"
            },
            destination: {
                latitude: 6.6, longitude: 3.4, address: "Drop Road",
                city: "Surulere", state: "Lagos", countryCode: "ng"
            },
            method: "RIDER",
            size: "SMALL",
            weightKg: 1,
            description: "Documents",
            preferredPickupTime: "Tomorrow 10:00 AM WAT"
        };

        assert.equal(isLocalRoute(input.pickup, input.destination), true);
        assert.equal(isLocalRoute(input.pickup, { ...input.destination, state: "Ogun" }), false);

        const created = await createWhatsAppDeliveryRequest(input, { appSecret });
        assert.equal(created.success, true);
        assert.equal(created.payer, "RECEIVER");
        assert.ok(created.customerPrice > 0);

        const uid = whatsappCustomerId(phone, appSecret);
        assert.match(uid, /^wa_[a-f0-9]{40}$/);
        assert.equal(uid.includes(phone), false);

        const deliveryRef = db.collection("deliveries").doc(created.deliveryId);
        const delivery = (await deliveryRef.get()).data();
        assert.equal(delivery.channel, "WHATSAPP");
        assert.equal(delivery.customerId, uid);
        assert.equal(delivery.customerPhone, phone);
        assert.equal(delivery.payer, "RECEIVER");
        assert.equal(delivery.paymentMethod, "PAYSTACK");
        assert.equal(delivery.paymentStatus, "PAYMENT_PENDING");
        assert.equal(delivery.deliveryType, "LOCAL");
        assert.equal(delivery.preferredPickupTime, "Tomorrow 10:00 AM WAT");
        assert.equal(delivery.pickupTimePreference, "SCHEDULED");

        const duplicate = await createWhatsAppDeliveryRequest(input, { appSecret });
        assert.equal(duplicate.alreadyCreated, true);
        assert.equal(duplicate.deliveryId, created.deliveryId);

        const payment = await acceptWhatsAppDeliveryQuote({
            customerPhone: phone,
            deliveryId: created.deliveryId,
            senderEmail: ""
        }, { appSecret });
        assert.equal(payment.paymentType, "RECEIVER");
        assert.match(payment.paymentUrl, /^https:\/\/dreypella\.github\.io\/Dreypella-Ride\/receiver-payment\.html\?token=/);

        const session = (await db.collection("whatsappPaymentSessions").doc(created.deliveryId).get()).data();
        assert.equal(session.status, "READY");
        assert.equal(session.paymentType, "RECEIVER");
        assert.equal(typeof session.receiverPaymentTokenEncrypted, "string");
        assert.equal(session.receiverPaymentToken, undefined);
        assert.equal(session.paymentUrl, undefined);
        assert.match(decryptSensitiveValue(session.receiverPaymentTokenEncrypted, appSecret), /^[A-Za-z0-9_-]{32,}$/);
        assert.equal(decryptSensitiveValue(session.paymentUrlEncrypted, appSecret), payment.paymentUrl);

        console.log("PASS: WhatsApp delivery quote uses the shared deliveries collection and Admin pricing.");
        console.log("PASS: local WhatsApp orders use the existing receiver-payment workflow.");
        console.log("PASS: phone identity is HMAC-derived and duplicate inbound requests are idempotent.");
    } finally {
        global.fetch = originalFetch;
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
