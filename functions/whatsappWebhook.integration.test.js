"use strict";

const assert = require("node:assert/strict");
const admin = require("./firebase-admin-compat");
admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || "dreypella-ride-4" });

const db = admin.firestore();
const appSecret = "whatsapp-conversation-test-secret";
const { processInbound, conversationIdForPhone } = require("./whatsappWebhook");

async function main() {
    const sender = "2348012345678";
    const conversationId = conversationIdForPhone(sender, appSecret);
    const conversationRef = db.collection("whatsappConversations").doc(conversationId);

    await conversationRef.set({
        state: "AWAITING_PACKAGE_DETAILS",
        draft: {
            pickup: { latitude: 6.5, longitude: 3.3, city: "Ikeja", state: "Lagos", countryCode: "ng" },
            destination: { latitude: 6.6, longitude: 3.4, city: "Surulere", state: "Lagos", countryCode: "ng" }
        }
    });

    const packageMessage = {
        sender,
        messageId: "pickup-package-message-001",
        text: "RIDER SMALL 1 DOCUMENTS",
        location: null
    };
    const packageReply = await processInbound(packageMessage, conversationRef, conversationId, appSecret);
    assert.match(packageReply, /When should the package be picked up/i);
    let conversation = (await conversationRef.get()).data();
    assert.equal(conversation.state, "AWAITING_PREFERRED_TIME");
    assert.equal(conversation.draft.method, "RIDER");
    assert.equal(conversation.draft.size, "SMALL");
    assert.equal(conversation.draft.weightKg, 1);

    const timeMessage = {
        sender,
        messageId: "pickup-time-message-002",
        text: "Tomorrow 10:00 AM WAT",
        location: null
    };
    const timeReply = await processInbound(timeMessage, conversationRef, conversationId, appSecret);
    assert.match(timeReply, /Sender name.*Recipient name/i);
    conversation = (await conversationRef.get()).data();
    assert.equal(conversation.state, "AWAITING_CONTACT_DETAILS");
    assert.equal(conversation.draft.preferredPickupTime, "Tomorrow 10:00 AM WAT");

    const duplicateReply = await processInbound(timeMessage, conversationRef, conversationId, appSecret);
    assert.equal(duplicateReply, timeReply, "duplicate WhatsApp messages must replay the same response");
    conversation = (await conversationRef.get()).data();
    assert.equal(conversation.draft.preferredPickupTime, "Tomorrow 10:00 AM WAT");

    await conversationRef.delete();
    console.log("PASS: WhatsApp package and preferred pickup-time conversation state is persisted idempotently.");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
