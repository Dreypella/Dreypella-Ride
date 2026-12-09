const admin = require("firebase-admin");
const { calculateCustomerPrice } = require("./deliveryCreation");
const { calculateWhatsAppRoadRoute } = require("./whatsappRouting");

const db = admin.firestore();

const ALLOWED_METHODS = new Set([
    "WALKER", "BICYCLIST", "RIDER", "DRIVER", "VEHICLE"
]);
const ALLOWED_SIZES = new Set(["SMALL", "MEDIUM", "LARGE"]);

function requireLocation(location, label) {
    const latitude = Number(location?.latitude ?? location?.lat);
    const longitude = Number(location?.longitude ?? location?.lng ?? location?.lon);

    if (
        !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
        !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    ) {
        throw new Error(`${label} must be supplied as a valid WhatsApp pin or verified map location.`);
    }

    return { latitude, longitude };
}

async function createWhatsAppDeliveryQuote(input, options = {}) {
    const data = input || {};
    const pickup = requireLocation(data.pickup, "Pickup");
    const destination = requireLocation(data.destination, "Destination");
    const method = String(data.method || "").toUpperCase();
    const size = String(data.size || "").toUpperCase();
    const weight = Number(data.weightKg ?? 1);

    if (!ALLOWED_METHODS.has(method)) {
        throw new Error("Please select a supported delivery method.");
    }
    if (!ALLOWED_SIZES.has(size)) {
        throw new Error("Please select a valid package size.");
    }
    if (!Number.isFinite(weight) || weight <= 0 || weight > 1000) {
        throw new Error("Please provide a valid package weight.");
    }

    // Customer-supplied distance and price are deliberately ignored.
    const route = await calculateWhatsAppRoadRoute(pickup, destination, {
        googleMapsApiKey: options.googleMapsApiKey
    });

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

    return {
        success: true,
        currency: "NGN",
        distanceKm: Number(route.distanceKm.toFixed(2)),
        estimatedDurationMinutes: Math.ceil(route.durationMinutes),
        routeProvider: route.provider,
        fallbackUsed: Boolean(route.fallbackUsed),
        price: customerPrice,
        quoteType: "ESTIMATE",
        requiresAvailabilityConfirmation: true,
        paymentStatus: "NOT_INITIATED"
    };
}

module.exports = {
    createWhatsAppDeliveryQuote,
    requireLocation
};
