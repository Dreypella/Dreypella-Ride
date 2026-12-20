"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const admin = require("./firebase-admin-compat");
admin.initializeApp({ projectId: "demo-dreypella-whatsapp-unit-test" });
const {
    safeEqual,
    verifySignature,
    conversationIdForPhone,
    normalizeInbound,
    parseRouteDetails,
    parsePackageDetails,
    parseContactDetails,
    sendWhatsAppText
} = require("./whatsappWebhook");

const secret = "whatsapp-test-app-secret";
const rawBody = Buffer.from(JSON.stringify({ object: "whatsapp_business_account" }));
const signature = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

assert.equal(safeEqual("same", "same"), true);
assert.equal(safeEqual("same", "other"), false);
assert.equal(verifySignature({ get: name => name === "x-hub-signature-256" ? signature : "", rawBody }, secret), true);
assert.equal(verifySignature({ get: () => "sha256=bad", rawBody }, secret), false);

const conversationId = conversationIdForPhone("2348012345678", secret);
assert.match(conversationId, /^[a-f0-9]{64}$/);
assert.equal(conversationId.includes("2348012345678"), false);

const inbound = normalizeInbound({
    id: "wamid.test-message-1",
    from: "2348012345678",
    type: "location",
    location: { latitude: 6.5, longitude: 3.3, address: "Test pickup", name: "Pickup" }
}, { phone_number_id: "123456789" });
assert.equal(inbound.sender, "2348012345678");
assert.equal(inbound.location.latitude, 6.5);
assert.equal(normalizeInbound({
    id: "wamid.invalid-location",
    from: "2348012345678",
    type: "location",
    location: { latitude: 100, longitude: 3.3 }
}, { phone_number_id: "123456789" }), null);

const route = parseRouteDetails("Ikeja, Lagos, NG | Surulere, Lagos, NG");
assert.equal(route.pickup.city, "Ikeja");
assert.equal(route.destination.state, "Lagos");
assert.equal(route.destination.countryCode, "ng");
assert.throws(() => parseRouteDetails("Ikeja | Surulere"), /city, state/);

const packageDetails = parsePackageDetails("RIDER SMALL 2.5 DOCUMENTS");
assert.equal(packageDetails.method, "RIDER");
assert.equal(packageDetails.size, "SMALL");
assert.equal(packageDetails.weightKg, 2.5);
assert.equal(packageDetails.description, "DOCUMENTS");
assert.throws(() => parsePackageDetails("RIDER SMALL 0"), /format/);

const contact = parseContactDetails("Customer Name | customer@example.com | Recipient Name | 2348012345678 | recipient@example.com");
assert.equal(contact.customerName, "Customer Name");
assert.equal(contact.recipientPhone, "2348012345678");
assert.throws(() => parseContactDetails("Customer Name | email"), /Sender name/);

let sentRequest;
sendWhatsAppText("123456789", "2348012345678", "Test reply", "test-access-token", {
    apiVersion: "v23.0",
    fetchImpl: async (url, options) => {
        sentRequest = { url, options };
        return { ok: true, json: async () => ({ messages: [{ id: "wamid.outbound" }] }) };
    }
}).then(result => {
    assert.equal(result.messages[0].id, "wamid.outbound");
    assert.match(sentRequest.url, /graph\.facebook\.com\/v23\.0\/123456789\/messages/);
    const body = JSON.parse(sentRequest.options.body);
    assert.equal(body.to, "2348012345678");
    assert.equal(body.text.body, "Test reply");
    console.log("WhatsApp webhook signature, privacy, conversation parsing and outbound API tests passed.");
}).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
