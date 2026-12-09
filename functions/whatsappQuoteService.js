const crypto = require("crypto");
const admin = require("firebase-admin");
const { calculateCustomerPrice } = require("./deliveryCreation");
const { calculateWhatsAppRoadRoute } = require("./whatsappRouting");

const db = admin.firestore();

const ALLOWED_METHODS = new Set([
    "WALKER",
    "BICYCLIST",
    "RIDER",
    "DRIVER",
    "VEHICLE"
]);

const ALLOWED_SIZES = new Set([
    "SMALL",
    "MEDIUM",
    "LARGE"
]);

function validateQuoteInput(input) {
    const method = String(input?.method || "").toUpperCase();
    const size = String(input?.size || "").toUpperCase();
    const weight = Number(input?.weightKg ?? 1);

    if (!ALLOWED_METHODS.has(method)) {
        throw new Error("Please select a supported delivery method.");
    }
    if (!ALLOWED_SIZES.has(size)) {
        throw new Error("Please select a valid package size.");
    }
    if (!Number.isFinite(weight) || weight <= 0 || weight > 100) {
        throw new Error("Package weight must be between 0 and 100 kg.");
    }

    return { method, size, weight };
}

/**
 * Server-only quote service. Call only after the WhatsApp conversation has
 * collected and validated both pinned locations and package details.
 * Never accept a distance or price supplied by the customer.
 */
async function createWhatsAppDeliveryQuote(input, options = {}) {
    const customerPhone = String(input?.customerPhone || "").replace(/[^0-9]/g, "");
    if (customerPhone.length < 8 || customerPhone.length > 15) {
        throw new Error("A valid WhatsApp customer number is required.");
    }

    const { method, size, weight } = validateQuoteInput(input);
    const route = await calculateWhatsAppRoadRoute(
        input.pickup,
        input.destination,
        { googleMapsApiKey: options.googleMapsApiKey }
    );

    const pricingSnapshot = await db.collection("settings").doc("pricing").get();
    if (!pricingSnapshot.exists) {
        throw new Error("Delivery pricing has not been configured. Please contact our team.");
    }

    const customerPrice = calculateCustomerPrice(
        route.distanceKm,
        method,
        size,
        weight,
        pricingSnapshot.data()
    );

    const quoteId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const quote = {
        quoteId,
        customerPhone,
        channel: "WHATSAPP",
        pickup: {
            latitude: Number(input.pickup.latitude ?? input.pickup.lat),
            longitude: Number(input.pickup.longitude ?? input.pickup.lng ?? input.pickup.lon),
            label: String(input.pickup.label || input.pickup.address || "").slice(0, 300)
        },
        destination: {
            latitude: Number(input.destination.latitude ?? input.destination.lat),
            longitude: Number(input.destination.longitude ?? input.destination.lng ?? input.destination.lon),
            label: String(input.destination.label || input.destination.address || "").slice(0, 300)
        },
        method,
        packageSize: size,
        packageWeightKg: weight,
        distanceKm: Number(route.distanceKm.toFixed(2)),
        estimatedDurationMinutes: Math.ceil(route.durationMinutes),
        routeProvider: route.provider,
        routeFallbackUsed: Boolean(route.fallbackUsed),
        routeFallbackReason: route.fallbackReason || null,
        customerPrice,
        currency: "NGN",
        status: "QUOTED",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        expiresAt: admin.firestore.Timestamp.fromDate(expiresAt)
    };

    await db.collection("whatsappDeliveryQuotes").doc(quoteId).create(quote);

    return {
        quoteId,
        distanceKm: quote.distanceKm,
        estimatedDurationMinutes: quote.estimatedDurationMinutes,
        routeProvider: quote.routeProvider,
        routeFallbackUsed: quote.routeFallbackUsed,
        customerPrice,
        currency: "NGN",
        expiresAt: expiresAt.toISOString()
    };
}

module.exports = {
    validateQuoteInput,
    createWhatsAppDeliveryQuote
};
