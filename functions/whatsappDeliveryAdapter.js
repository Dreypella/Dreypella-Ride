"use strict";

const crypto = require("node:crypto");
const admin = require("./firebase-admin-compat");
const { createDelivery } = require("./deliveryCreation");
const { initializeDeliveryPayment, verifyDeliveryPayment } = require("./deliveryPayments");
const { createReceiverPaymentRequest, verifyReceiverPayment } = require("./receiverPayments");

const db = admin.firestore();
const PAYMENT_BASE_URL = "https://dreypella.github.io/Dreypella-Ride/";

function normalizePhone(value) {
    return String(value || "").replace(/[^0-9]/g, "");
}

function whatsappCustomerId(phone, appSecret) {
    const normalized = normalizePhone(phone);
    if (normalized.length < 8 || normalized.length > 15) {
        throw new Error("A valid WhatsApp number is required.");
    }
    const digest = crypto.createHmac("sha256", String(appSecret)).update(normalized).digest("hex");
    return "wa_" + digest.slice(0, 40);
}

function encryptSensitiveValue(value, appSecret) {
    const key = crypto.createHash("sha256").update(String(appSecret)).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [iv, tag, encrypted].map(part => part.toString("base64url")).join(".");
}

function decryptSensitiveValue(value, appSecret) {
    const [ivText, tagText, encryptedText] = String(value || "").split(".");
    if (!ivText || !tagText || !encryptedText) throw new Error("Encrypted WhatsApp payment data is invalid.");
    const key = crypto.createHash("sha256").update(String(appSecret)).digest();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    return Buffer.concat([
        decipher.update(Buffer.from(encryptedText, "base64url")),
        decipher.final()
    ]).toString("utf8");
}

function isLocalRoute(pickup, destination) {
    return String(pickup.countryCode || "").toLowerCase() === "ng" &&
        String(destination.countryCode || "").toLowerCase() === "ng" &&
        String(pickup.state || "").trim().toLowerCase() === String(destination.state || "").trim().toLowerCase();
}

function validateEmail(value, label) {
    const email = String(value || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("A valid " + label + " email address is required for secure payment.");
    }
    return email;
}

async function createWhatsAppDeliveryRequest(input, options = {}) {
    const phone = normalizePhone(input?.customerPhone);
    const appSecret = String(options.appSecret || "");
    if (!appSecret) throw new Error("WhatsApp identity protection is not configured.");

    const uid = whatsappCustomerId(phone, appSecret);
    const idempotencyKey = String(input?.idempotencyKey || "").trim();
    if (!idempotencyKey) throw new Error("An inbound message reference is required.");

    const requestId = crypto.createHash("sha256").update(uid + ":" + idempotencyKey).digest("hex");
    const requestRef = db.collection("whatsappDeliveryRequests").doc(requestId);
    const previous = await requestRef.get();
    if (previous.exists) {
        const record = previous.data() || {};
        if (record.status === "CREATED" && record.deliveryId) {
            return {
                success: true,
                alreadyCreated: true,
                deliveryId: record.deliveryId,
                bookingReference: record.bookingReference,
                customerPrice: record.customerPrice,
                deliveryType: record.deliveryType,
                payer: record.payer
            };
        }
        throw new Error("This WhatsApp delivery request is already being processed. Please wait or contact support.");
    }

    await requestRef.create({
        customerId: uid,
        customerPhone: phone,
        idempotencyKey: requestId,
        status: "PROCESSING",
        createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    try {
        const pickup = input.pickup || {};
        const destination = input.destination || {};
        const payer = isLocalRoute(pickup, destination) ? "RECEIVER" : "SENDER";
        const senderEmail = payer === "SENDER"
            ? validateEmail(input.senderEmail, "sender")
            : String(input.senderEmail || "").trim().toLowerCase();
        const recipientEmail = payer === "RECEIVER"
            ? validateEmail(input.recipientEmail, "recipient")
            : String(input.recipientEmail || "").trim().toLowerCase();

        const result = await createDelivery({
            pickup: {
                ...pickup,
                lat: Number(pickup.latitude ?? pickup.lat),
                lon: Number(pickup.longitude ?? pickup.lon)
            },
            destinations: [{
                destination: {
                    ...destination,
                    lat: Number(destination.latitude ?? destination.lat),
                    lon: Number(destination.longitude ?? destination.lon)
                },
                recipientName: String(input.recipientName || "").trim(),
                recipientPhone: normalizePhone(input.recipientPhone),
                recipientEmail,
                instructions: String(input.instructions || "").slice(0, 500)
            }],
            method: String(input.method || "").toUpperCase(),
            size: String(input.size || "").toUpperCase(),
            weight: Number(input.weightKg),
            category: String(input.category || "PACKAGE").slice(0, 80),
            description: String(input.description || "").slice(0, 1000),
            packageValue: Number(input.packageValue || 0),
            payer,
            paymentMethod: "PAYSTACK"
        }, {
            auth: {
                uid,
                token: { email: senderEmail }
            }
        });

        const deliveryRef = db.collection("deliveries").doc(result.deliveryId);
        await deliveryRef.update({
            channel: "WHATSAPP",
            customerPhone: phone,
            customerName: String(input.customerName || "").slice(0, 120),
            whatsappConversationId: String(input.conversationId || ""),
            whatsappOrderStatus: "QUOTE_ISSUED",
            preferredPickupTime: String(input.preferredPickupTime || "ASAP").slice(0, 120),
            pickupTimePreference: String(input.preferredPickupTime || "ASAP").trim().toUpperCase() === "ASAP" ? "ASAP" : "SCHEDULED",
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        await requestRef.update({
            status: "CREATED",
            deliveryId: result.deliveryId,
            bookingReference: result.bookingReference,
            customerPrice: result.customerPrice,
            deliveryType: result.deliveryType,
            payer,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return {
            success: true,
            alreadyCreated: false,
            deliveryId: result.deliveryId,
            bookingReference: result.bookingReference,
            customerPrice: result.customerPrice,
            distanceKm: result.distanceKm,
            estimatedTime: result.estimatedTime,
            deliveryType: result.deliveryType,
            payer
        };
    } catch (error) {
        await requestRef.update({
            status: "FAILED",
            failureReason: String(error.message || "Delivery request failed.").slice(0, 500),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        throw error;
    }
}

async function acceptWhatsAppDeliveryQuote(input, options = {}) {
    const phone = normalizePhone(input?.customerPhone);
    const uid = whatsappCustomerId(phone, options.appSecret);
    const deliveryId = String(input?.deliveryId || "").trim();
    if (!deliveryId) throw new Error("Delivery reference is required.");

    const deliveryRef = db.collection("deliveries").doc(deliveryId);
    const deliverySnapshot = await deliveryRef.get();
    if (!deliverySnapshot.exists) throw new Error("Delivery request was not found.");
    const delivery = deliverySnapshot.data() || {};
    if (delivery.channel !== "WHATSAPP" || delivery.customerId !== uid || delivery.customerPhone !== phone) {
        throw new Error("This WhatsApp delivery request does not belong to this conversation.");
    }

    const sessionRef = db.collection("whatsappPaymentSessions").doc(deliveryId);
    const previous = await sessionRef.get();
    if (previous.exists && previous.data()?.status === "READY") {
        const record = previous.data();
        return {
            ...record,
            paymentUrl: decryptSensitiveValue(record.paymentUrlEncrypted, options.appSecret)
        };
    }
    if (previous.exists && previous.data()?.status === "PROCESSING") {
        throw new Error("Your payment link is being prepared. Please wait a moment.");
    }
    if (!previous.exists) {
        await sessionRef.create({
            deliveryId,
            customerId: uid,
            status: "PROCESSING",
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
    }

    try {
        let payment;
        let paymentType;
        if (String(delivery.payer || "").toUpperCase() === "RECEIVER") {
            payment = await createReceiverPaymentRequest(
                { deliveryId, destinationIndex: 0 },
                { auth: { uid } }
            );
            paymentType = "RECEIVER";
            const tokenMatch = String(payment.paymentUrl || "").match(/[?&]token=([^&]+)/);
            if (!tokenMatch) throw new Error("Receiver payment link did not contain its secure token.");
            payment.receiverPaymentToken = decodeURIComponent(tokenMatch[1]);
            payment.paymentUrl = PAYMENT_BASE_URL + String(payment.paymentUrl).replace(/^\//, "");
        } else {
            const email = validateEmail(input.senderEmail, "sender");
            payment = await initializeDeliveryPayment(
                { deliveryId },
                { auth: { uid, token: { email } } }
            );
            paymentType = "SENDER";
        }

        const paymentUrl = payment.authorizationUrl || payment.paymentUrl;
        const result = {
            deliveryId,
            paymentType,
            paymentUrl,
            reference: payment.reference || null,
            amount: Number(payment.amount || delivery.customerPrice),
            currency: "NGN",
            status: "READY"
        };
        await sessionRef.set({
            deliveryId,
            customerId: uid,
            paymentType,
            reference: payment.reference || null,
            amount: result.amount,
            currency: "NGN",
            paymentUrlEncrypted: encryptSensitiveValue(paymentUrl, options.appSecret),
            receiverPaymentTokenEncrypted: payment.receiverPaymentToken
                ? encryptSensitiveValue(payment.receiverPaymentToken, options.appSecret)
                : null,
            status: "READY",
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        await deliveryRef.update({
            whatsappOrderStatus: "AWAITING_PAYMENT",
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        return result;
    } catch (error) {
        await sessionRef.set({
            status: "FAILED",
            failureReason: String(error.message || "Unable to prepare payment.").slice(0, 500),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        throw error;
    }
}

async function verifyWhatsAppDeliveryPayment(input, options = {}) {
    const phone = normalizePhone(input?.customerPhone);
    const uid = whatsappCustomerId(phone, options.appSecret);
    const deliveryId = String(input?.deliveryId || "").trim();
    const reference = String(input?.reference || "").trim();
    if (!deliveryId || !reference) throw new Error("Delivery and payment references are required.");

    const deliveryRef = db.collection("deliveries").doc(deliveryId);
    const sessionRef = db.collection("whatsappPaymentSessions").doc(deliveryId);
    const [deliverySnapshot, sessionSnapshot] = await Promise.all([deliveryRef.get(), sessionRef.get()]);
    if (!deliverySnapshot.exists || !sessionSnapshot.exists) throw new Error("The WhatsApp delivery payment session was not found.");
    const delivery = deliverySnapshot.data() || {};
    const session = sessionSnapshot.data() || {};
    if (delivery.customerId !== uid || delivery.customerPhone !== phone || delivery.channel !== "WHATSAPP") {
        throw new Error("This delivery payment does not belong to this WhatsApp conversation.");
    }
    if (session.paymentType === "RECEIVER") {
        return verifyReceiverPayment({
            token: decryptSensitiveValue(session.receiverPaymentTokenEncrypted, options.appSecret),
            reference
        });
    }
    if (session.reference && session.reference !== reference) {
        throw new Error("Payment reference does not match the issued payment session.");
    }
    return verifyDeliveryPayment(
        { reference },
        { auth: { uid, token: { email: String(input.senderEmail || "") } } }
    );
}

module.exports = {
    normalizePhone,
    whatsappCustomerId,
    encryptSensitiveValue,
    decryptSensitiveValue,
    isLocalRoute,
    createWhatsAppDeliveryRequest,
    acceptWhatsAppDeliveryQuote,
    verifyWhatsAppDeliveryPayment
};
