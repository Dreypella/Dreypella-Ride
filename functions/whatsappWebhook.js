const crypto = require("crypto");
const admin = require("firebase-admin");
const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");
const { googleMapsApiKey, calculateWhatsAppRoadRoute } = require("./whatsappRouting");

const db = admin.firestore();
const whatsappAppSecret = defineSecret("WHATSAPP_APP_SECRET");
const whatsappVerifyToken = defineString("WHATSAPP_VERIFY_TOKEN");

function safeEqual(left, right) {
    const a = Buffer.from(String(left || ""));
    const b = Buffer.from(String(right || ""));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verifySignature(req, appSecret) {
    const supplied = req.get("x-hub-signature-256") || "";
    if (!supplied.startsWith("sha256=") || !Buffer.isBuffer(req.rawBody)) {
        return false;
    }

    const expected = "sha256=" + crypto
        .createHmac("sha256", appSecret)
        .update(req.rawBody)
        .digest("hex");

    return safeEqual(supplied, expected);
}

function extractText(message) {
    if (!message || typeof message !== "object") return "";
    if (message.type === "text") return String(message.text?.body || "");
    if (message.type === "button") return String(message.button?.text || "");
    if (message.type === "interactive") {
        return String(
            message.interactive?.button_reply?.title ||
            message.interactive?.list_reply?.title ||
            ""
        );
    }
    return "";
}

function normalizeInbound(message, metadata) {
    const sender = String(message.from || "").replace(/[^0-9]/g, "");
    const messageId = String(message.id || "");
    if (!sender || !messageId) return null;

    return {
        messageId,
        sender,
        phoneNumberId: String(metadata.phone_number_id || ""),
        displayPhoneNumber: String(metadata.display_phone_number || ""),
        type: String(message.type || "unknown"),
        text: extractText(message).slice(0, 4000),
        location: message.type === "location" && message.location
            ? {
                latitude: Number(message.location.latitude),
                longitude: Number(message.location.longitude),
                address: String(message.location.address || "").slice(0, 500),
                name: String(message.location.name || "").slice(0, 200)
            }
            : null,
        timestamp: String(message.timestamp || ""),
        receivedAt: admin.firestore.FieldValue.serverTimestamp(),
        processingStatus: "RECEIVED",
        channel: "WHATSAPP_CLOUD_API"
    };
}

async function persistInbound(message, metadata) {
    const inbound = normalizeInbound(message, metadata);
    if (!inbound) return;

    // Hash provider IDs before using them as Firestore document IDs.
    const documentId = crypto
        .createHash("sha256")
        .update(inbound.messageId)
        .digest("hex");

    const messageRef = db.collection("whatsappInboundMessages").doc(documentId);
    const conversationRef = db.collection("whatsappConversations").doc(inbound.sender);

    await db.runTransaction(async (transaction) => {
        const existing = await transaction.get(messageRef);
        if (existing.exists) return;

        transaction.create(messageRef, inbound);
        transaction.set(conversationRef, {
            customerPhone: inbound.sender,
            lastInboundAt: admin.firestore.FieldValue.serverTimestamp(),
            lastMessageType: inbound.type,
            lastMessagePreview: inbound.text,
            channel: "WHATSAPP_CLOUD_API",
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
    });
}

exports.whatsappWebhook = onRequest(
    {
        region: "europe-west1",
        secrets: [whatsappAppSecret, googleMapsApiKey],
        cors: false,
        maxInstances: 10
    },
    async (req, res) => {
        if (req.method === "GET") {
            const mode = String(req.query["hub.mode"] || "");
            const token = String(req.query["hub.verify_token"] || "");
            const challenge = String(req.query["hub.challenge"] || "");

            if (
                mode === "subscribe" &&
                challenge &&
                safeEqual(token, whatsappVerifyToken.value())
            ) {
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
            if (body.object !== "whatsapp_business_account") {
                return res.sendStatus(404);
            }

            for (const entry of body.entry || []) {
                for (const change of entry.changes || []) {
                    const value = change.value || {};
                    const metadata = value.metadata || {};

                    for (const message of value.messages || []) {
                        await persistInbound(message, metadata);
                    }

                    // Delivery/read statuses are acknowledged by the webhook.
                    // Payment and order state must never be inferred from a
                    // WhatsApp delivery status.
                }
            }

            return res.sendStatus(200);
        } catch (error) {
            console.error("WhatsApp webhook processing failed:", error);
            return res.sendStatus(500);
        }
    }
);
