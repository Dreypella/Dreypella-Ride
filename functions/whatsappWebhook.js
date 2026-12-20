"use strict";

const crypto = require("node:crypto");
const admin = require("./firebase-admin-compat");
const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");
const {
    createWhatsAppDeliveryRequest,
    acceptWhatsAppDeliveryQuote,
    verifyWhatsAppDeliveryPayment,
    encryptSensitiveValue,
    decryptSensitiveValue
} = require("./whatsappDeliveryAdapter");

const db = admin.firestore();
const whatsappAppSecret = defineSecret("WHATSAPP_APP_SECRET");
const whatsappAccessToken = defineSecret("WHATSAPP_ACCESS_TOKEN");
const whatsappVerifyToken = defineSecret("WHATSAPP_VERIFY_TOKEN");
const graphApiVersion = defineString("WHATSAPP_GRAPH_API_VERSION", { default: "v23.0" });

function safeEqual(left, right) {
    const a = Buffer.from(String(left || ""));
    const b = Buffer.from(String(right || ""));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verifySignature(req, appSecret) {
    const supplied = req.get("x-hub-signature-256") || "";
    if (!supplied.startsWith("sha256=") || !Buffer.isBuffer(req.rawBody) || !appSecret) return false;
    const expected = "sha256=" + crypto.createHmac("sha256", appSecret).update(req.rawBody).digest("hex");
    return safeEqual(supplied, expected);
}

function conversationIdForPhone(phone, appSecret) {
    return crypto.createHmac("sha256", String(appSecret))
        .update(String(phone || "").replace(/[^0-9]/g, ""))
        .digest("hex");
}

function extractText(message) {
    if (!message || typeof message !== "object") return "";
    if (message.type === "text") return String(message.text?.body || "");
    if (message.type === "button") return String(message.button?.text || "");
    if (message.type === "interactive") {
        return String(message.interactive?.button_reply?.title || message.interactive?.list_reply?.title || "");
    }
    return "";
}

function normalizeInbound(message, metadata) {
    const sender = String(message.from || "").replace(/[^0-9]/g, "");
    const messageId = String(message.id || "");
    if (sender.length < 8 || sender.length > 15 || !messageId) return null;
    const location = message.type === "location" && message.location
        ? {
            latitude: Number(message.location.latitude),
            longitude: Number(message.location.longitude),
            address: String(message.location.address || "").slice(0, 500),
            name: String(message.location.name || "").slice(0, 200)
        }
        : null;
    if (location && (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude) ||
        location.latitude < -90 || location.latitude > 90 || location.longitude < -180 || location.longitude > 180)) {
        return null;
    }
    return {
        messageId,
        sender,
        phoneNumberId: String(metadata.phone_number_id || ""),
        type: String(message.type || "unknown"),
        text: extractText(message).trim().slice(0, 4000),
        location,
        timestamp: String(message.timestamp || ""),
        receivedAt: admin.firestore.FieldValue.serverTimestamp(),
        processingStatus: "RECEIVED",
        channel: "WHATSAPP_CLOUD_API"
    };
}

async function sendWhatsAppText(phoneNumberId, recipient, body, accessToken, options = {}) {
    if (!phoneNumberId || !recipient || !accessToken) {
        throw new Error("WhatsApp outbound messaging credentials are not configured.");
    }
    const fetchImpl = options.fetchImpl || fetch;
    const version = String(options.apiVersion || "v23.0").replace(/[^a-zA-Z0-9.]/g, "");
    const response = await fetchImpl(
        "https://graph.facebook.com/" + version + "/" + encodeURIComponent(phoneNumberId) + "/messages",
        {
            method: "POST",
            headers: {
                Authorization: "Bearer " + accessToken,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: recipient,
                type: "text",
                text: { preview_url: false, body: String(body).slice(0, 4000) }
            })
        }
    );
    if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error("WhatsApp message delivery failed (" + response.status + "): " + detail.slice(0, 300));
    }
    return response.json();
}

async function persistInbound(message, metadata, appSecret) {
    const inbound = normalizeInbound(message, metadata);
    if (!inbound) return null;
    const messageKey = crypto.createHash("sha256").update(inbound.messageId).digest("hex");
    const conversationId = conversationIdForPhone(inbound.sender, appSecret);
    const messageRef = db.collection("whatsappInboundMessages").doc(messageKey);
    const conversationRef = db.collection("whatsappConversations").doc(conversationId);
    let isNew = false;

    await db.runTransaction(async transaction => {
        const existing = await transaction.get(messageRef);
        if (existing.exists) return;
        transaction.create(messageRef, inbound);
        transaction.set(conversationRef, {
            customerPhone: inbound.sender,
            phoneNumberId: inbound.phoneNumberId,
            channel: "WHATSAPP_CLOUD_API",
            lastInboundAt: admin.firestore.FieldValue.serverTimestamp(),
            lastMessageType: inbound.type,
            lastMessagePreview: inbound.text,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        isNew = true;
    });

    return { inbound, conversationId, conversationRef, messageRef, isNew };
}

function parseRouteDetails(text) {
    const parts = String(text || "").split("|").map(part => part.trim());
    if (parts.length !== 2) throw new Error("Send two locations separated by |. Example: Pickup city, state, NG | Drop city, state, NG");
    const parse = (value, label) => {
        const fields = value.split(",").map(item => item.trim()).filter(Boolean);
        if (fields.length < 3) throw new Error(label + " must include city, state and two-letter country code.");
        const countryCode = fields[fields.length - 1].toLowerCase();
        if (!/^[a-z]{2}$/.test(countryCode)) throw new Error(label + " country must be a two-letter ISO country code, such as NG.");
        return { city: fields.slice(0, -2).join(", "), state: fields[fields.length - 2], countryCode };
    };
    return { pickup: parse(parts[0], "Pickup"), destination: parse(parts[1], "Destination") };
}

function parsePackageDetails(text) {
    const match = String(text || "").trim().match(/^(WALKER|BICYCLIST|RIDER|DRIVER|VEHICLE)\s+(SMALL|MEDIUM|LARGE)\s+([0-9]+(?:\.[0-9]+)?)\s*(?:KG)?\s+(.+)$/i);
    if (!match) throw new Error("Use this format: RIDER SMALL 1 DOCUMENTS. Include delivery method, package size, weight in kg and a short description.");
    const weightKg = Number(match[3]);
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 100) throw new Error("Package weight must be between 0 and 100 kg.");
    return { method: match[1].toUpperCase(), size: match[2].toUpperCase(), weightKg, description: match[4].trim().slice(0, 1000) };
}

function parseContactDetails(text) {
    const fields = String(text || "").split("|").map(item => item.trim());
    if (fields.length < 5) throw new Error("Send: Sender name | Sender email (or -) | Recipient name | Recipient phone | Recipient email");
    const recipientPhone = fields[3].replace(/[^0-9]/g, "");
    if (recipientPhone.length < 8 || recipientPhone.length > 15) throw new Error("Enter a valid recipient phone number with country code.");
    return {
        customerName: fields[0].slice(0, 120),
        senderEmail: fields[1] === "-" ? "" : fields[1].toLowerCase(),
        recipientName: fields[2].slice(0, 120),
        recipientPhone,
        recipientEmail: fields[4].toLowerCase()
    };
}

function locationWithDetails(pin, details) {
    return {
        latitude: pin.latitude,
        longitude: pin.longitude,
        name: pin.name || "",
        address: pin.address || "",
        city: details.city,
        state: details.state,
        countryCode: details.countryCode
    };
}

async function processInbound(inbound, conversationRef, conversationId, appSecret) {
    const snapshot = await conversationRef.get();
    const conversation = snapshot.exists ? snapshot.data() || {} : {};
    if (conversation.lastProcessedMessageId === inbound.messageId &&
        (conversation.lastReply || conversation.lastReplyEncrypted)) {
        return conversation.lastReplyEncrypted
            ? decryptSensitiveValue(conversation.lastReplyEncrypted, appSecret)
            : conversation.lastReply;
    }
    const state = String(conversation.state || "NEW").toUpperCase();
    const draft = { ...(conversation.draft || {}) };
    const text = String(inbound.text || "").trim();
    const upper = text.toUpperCase();
    let reply = "";

    if (["START", "DELIVERY", "NEW DELIVERY"].includes(upper) && state === "PAYMENT_VERIFIED") {
        await conversationRef.set({ state: "NEW", draft: {}, lastReplyEncrypted: admin.firestore.FieldValue.delete(), updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
        return "Welcome back. Send your pickup location as a WhatsApp location pin.";
    }

    if (upper === "CANCEL" && !draft.deliveryId) {
        await conversationRef.set({ state: "AWAITING_PICKUP", draft: {}, lastReplyEncrypted: admin.firestore.FieldValue.delete(), updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
        return "Your draft request has been cleared. Send your pickup location as a WhatsApp location pin to start again.";
    }

    switch (state) {
        case "NEW":
        case "AWAITING_PICKUP":
            if (!inbound.location) {
                reply = "To request a delivery, send your pickup location using the WhatsApp location attachment. You can type DELIVERY to restart.";
                break;
            }
            draft.pickupPin = inbound.location;
            await conversationRef.set({ state: "AWAITING_DESTINATION", draft, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
            reply = "Pickup pin received. Now send the destination as a WhatsApp location pin.";
            break;

        case "AWAITING_DESTINATION":
            if (!inbound.location) {
                reply = "Please send the delivery destination using the WhatsApp location attachment.";
                break;
            }
            draft.destinationPin = inbound.location;
            await conversationRef.set({ state: "AWAITING_ROUTE_DETAILS", draft, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
            reply = "Destination pin received. Now send: Pickup city, state, country code | Destination city, state, country code. Example: Ikeja, Lagos, NG | Surulere, Lagos, NG";
            break;

        case "AWAITING_ROUTE_DETAILS": {
            const route = parseRouteDetails(text);
            draft.pickup = locationWithDetails(draft.pickupPin, route.pickup);
            draft.destination = locationWithDetails(draft.destinationPin, route.destination);
            await conversationRef.set({ state: "AWAITING_PACKAGE_DETAILS", draft, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
            reply = "Now send package details in this format: RIDER SMALL 1 DOCUMENTS. Supported methods: WALKER, BICYCLIST, RIDER, DRIVER or VEHICLE. Sizes: SMALL, MEDIUM or LARGE.";
            break;
        }

        case "AWAITING_PACKAGE_DETAILS": {
            const packageDetails = parsePackageDetails(text);
            Object.assign(draft, packageDetails);
            await conversationRef.set({ state: "AWAITING_PREFERRED_TIME", draft, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
            reply = "When should the package be picked up? Reply ASAP or provide a date, time and time zone, for example: Tomorrow 10:00 AM WAT.";
            break;
        }

        case "AWAITING_PREFERRED_TIME":
            if (!text || text.length > 120) {
                reply = "Please provide a pickup time in 120 characters or fewer, including the date and time zone, or reply ASAP.";
                break;
            }
            draft.preferredPickupTime = upper === "NOW" ? "ASAP" : text.slice(0, 120);
            await conversationRef.set({ state: "AWAITING_CONTACT_DETAILS", draft, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
            reply = "Send: Sender name | Sender email (or -) | Recipient name | Recipient phone with country code | Recipient email. Local same-state requests use receiver payment; other routes require sender upfront payment.";
            break;

        case "AWAITING_CONTACT_DETAILS": {
            const contact = parseContactDetails(text);
            Object.assign(draft, contact);
            const created = await createWhatsAppDeliveryRequest({
                customerPhone: inbound.sender,
                conversationId,
                idempotencyKey: inbound.messageId,
                customerName: draft.customerName,
                senderEmail: draft.senderEmail,
                recipientName: draft.recipientName,
                recipientPhone: draft.recipientPhone,
                recipientEmail: draft.recipientEmail,
                pickup: draft.pickup,
                destination: draft.destination,
                method: draft.method,
                size: draft.size,
                weightKg: draft.weightKg,
                description: draft.description,
                preferredPickupTime: draft.preferredPickupTime,
                category: "PACKAGE",
                instructions: ""
            }, { appSecret });
            draft.deliveryId = created.deliveryId;
            draft.bookingReference = created.bookingReference;
            draft.customerPrice = created.customerPrice;
            draft.deliveryType = created.deliveryType;
            draft.payer = created.payer;
            await conversationRef.set({
                state: "AWAITING_QUOTE_ACCEPTANCE",
                draft,
                lastProcessedMessageId: inbound.messageId,
                lastReplyEncrypted: admin.firestore.FieldValue.delete(),
                lastReply: "Delivery quote " + created.bookingReference + ": " + created.distanceKm.toFixed(2) + " km, estimated " + created.estimatedTime + ", pickup preference " + draft.preferredPickupTime + ", total ₦" + created.customerPrice.toLocaleString("en-NG") + ". " + (created.payer === "RECEIVER" ? "The recipient pays for this local delivery." : "Sender upfront payment is required for this route.") + " Reply ACCEPT to proceed or contact support if you need to amend the request.",
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
            return (await conversationRef.get()).data().lastReply;
        }

        case "AWAITING_QUOTE_ACCEPTANCE":
            if (upper !== "ACCEPT") {
                reply = "Your quote is waiting. Reply ACCEPT to proceed with the quoted delivery, or contact support if the details need changing.";
                break;
            }
            {
                const payment = await acceptWhatsAppDeliveryQuote({
                    customerPhone: inbound.sender,
                    deliveryId: draft.deliveryId,
                    senderEmail: draft.senderEmail
                }, { appSecret });
                draft.paymentType = payment.paymentType;
                draft.paymentReference = payment.reference;
                const paymentReply = "Quote accepted. Pay ₦" + payment.amount.toLocaleString("en-NG") + " using this secure link: " + payment.paymentUrl + ". After payment, reply PAID followed by the payment reference.";
                await conversationRef.set({
                    state: "AWAITING_PAYMENT",
                    draft,
                    lastProcessedMessageId: inbound.messageId,
                    lastReply: admin.firestore.FieldValue.delete(),
                    lastReplyEncrypted: encryptSensitiveValue(paymentReply, appSecret),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
                return paymentReply;
            }

        case "AWAITING_PAYMENT": {
            const match = text.match(/^(?:PAID\s+)?([A-Za-z0-9_-]{8,100})$/i);
            if (!match) {
                reply = "Payment is still awaiting verification. After completing the secure payment page, reply PAID followed by the payment reference.";
                break;
            }
            const verified = await verifyWhatsAppDeliveryPayment({
                customerPhone: inbound.sender,
                deliveryId: draft.deliveryId,
                reference: match[1],
                senderEmail: draft.senderEmail
            }, { appSecret });
            await conversationRef.set({
                state: "PAYMENT_VERIFIED",
                draft: { ...draft, paymentReference: match[1], paymentVerifiedAt: admin.firestore.FieldValue.serverTimestamp() },
                lastProcessedMessageId: inbound.messageId,
                lastReplyEncrypted: admin.firestore.FieldValue.delete(),
                lastReply: "Payment verified successfully for " + draft.bookingReference + ". Your delivery is now in the existing Dreypella dispatch workflow. Keep this reference for tracking: " + draft.bookingReference + ".",
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
            return (await conversationRef.get()).data().lastReply;
        }

        case "PAYMENT_VERIFIED":
            reply = "Your delivery payment is verified and the request is in the Dreypella dispatch workflow. Reply NEW DELIVERY to start another request.";
            break;

        default:
            await conversationRef.set({ state: "NEW", draft: {}, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
            reply = "Welcome to Dreypella Ride. Send your pickup location as a WhatsApp location pin to begin a delivery request.";
            break;
    }

    await conversationRef.set({
        lastReply: reply,
        lastReplyEncrypted: admin.firestore.FieldValue.delete(),
        lastProcessedMessageId: inbound.messageId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    return reply;
}

exports.whatsappWebhook = onRequest(
    {
        region: "europe-west1",
        secrets: [whatsappAppSecret, whatsappAccessToken, whatsappVerifyToken],
        cors: false,
        maxInstances: 10
    },
    async (req, res) => {
        if (req.method === "GET") {
            const mode = String(req.query["hub.mode"] || "");
            const token = String(req.query["hub.verify_token"] || "");
            const challenge = String(req.query["hub.challenge"] || "");
            if (mode === "subscribe" && challenge && safeEqual(token, whatsappVerifyToken.value())) {
                return res.status(200).send(challenge);
            }
            return res.sendStatus(403);
        }

        if (req.method !== "POST") {
            res.set("Allow", "GET, POST");
            return res.sendStatus(405);
        }

        if (!verifySignature(req, whatsappAppSecret.value())) {
            return res.sendStatus(401);
        }

        try {
            const body = req.body || {};
            if (body.object !== "whatsapp_business_account") return res.sendStatus(404);

            for (const entry of body.entry || []) {
                for (const change of entry.changes || []) {
                    const value = change.value || {};
                    const metadata = value.metadata || {};
                    for (const message of value.messages || []) {
                        const persisted = await persistInbound(message, metadata, whatsappAppSecret.value());
                        if (!persisted) continue;

                        let reply;
                        try {
                            reply = await processInbound(
                                persisted.inbound,
                                persisted.conversationRef,
                                persisted.conversationId,
                                whatsappAppSecret.value()
                            );
                        } catch (error) {
                            console.error("WhatsApp delivery workflow failed:", error);
                            reply = error.message || "Unable to process the delivery request. Please contact Dreypella support.";
                            await persisted.conversationRef.set({
                                lastReply: reply,
                                lastReplyEncrypted: admin.firestore.FieldValue.delete(),
                                lastProcessingError: String(error.message || "Unknown error").slice(0, 500),
                                updatedAt: admin.firestore.FieldValue.serverTimestamp()
                            }, { merge: true });
                        }

                        if (reply) {
                            await sendWhatsAppText(
                                metadata.phone_number_id,
                                persisted.inbound.sender,
                                reply,
                                whatsappAccessToken.value(),
                                { apiVersion: graphApiVersion.value() }
                            );
                        }
                        await persisted.messageRef.update({
                            processingStatus: "RESPONDED",
                            respondedAt: admin.firestore.FieldValue.serverTimestamp()
                        });
                    }
                }
            }
            return res.sendStatus(200);
        } catch (error) {
            console.error("WhatsApp webhook processing failed:", error);
            return res.sendStatus(500);
        }
    }
);

module.exports = {
    whatsappWebhook: exports.whatsappWebhook,
    safeEqual,
    verifySignature,
    conversationIdForPhone,
    normalizeInbound,
    parseRouteDetails,
    parsePackageDetails,
    parseContactDetails,
    sendWhatsAppText,
    persistInbound,
    processInbound
};
