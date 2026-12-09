const { defineSecret } = require("firebase-functions/params");

const googleMapsApiKey = defineSecret("GOOGLE_MAPS_API_KEY");

function validateCoordinatePair(latitude, longitude, label) {
    const lat = Number(latitude);
    const lng = Number(longitude);

    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 || lat > 90 ||
        lng < -180 || lng > 180
    ) {
        throw new Error(`${label} coordinates are invalid.`);
    }

    return { latitude: lat, longitude: lng };
}

function parseDurationSeconds(value) {
    const match = String(value || "").match(/^(\\d+(?:\\.\\d+)?)s$/);
    return match ? Number(match[1]) : null;
}

async function googleMapsRoute(origin, destination, apiKey) {
    const response = await fetch(
        "https://routes.googleapis.com/directions/v2:computeRoutes",
        {
            method: "POST",
            signal: AbortSignal.timeout(12000),
            headers: {
                "Content-Type": "application/json",
                "X-Goog-Api-Key": apiKey,
                "X-Goog-FieldMask": "routes.distanceMeters,routes.duration"
            },
            body: JSON.stringify({
                origin: {
                    location: {
                        latLng: {
                            latitude: origin.latitude,
                            longitude: origin.longitude
                        }
                    }
                },
                destination: {
                    location: {
                        latLng: {
                            latitude: destination.latitude,
                            longitude: destination.longitude
                        }
                    }
                },
                travelMode: "DRIVE",
                routingPreference: "TRAFFIC_UNAWARE",
                computeAlternativeRoutes: false,
                units: "METRIC"
            })
        }
    );

    if (!response.ok) {
        throw new Error(`Google Routes returned HTTP ${response.status}.`);
    }

    const payload = await response.json();
    const route = payload.routes?.[0];
    const distanceKm = Number(route?.distanceMeters) / 1000;
    const durationSeconds = parseDurationSeconds(route?.duration);

    if (
        !Number.isFinite(distanceKm) || distanceKm <= 0 ||
        !Number.isFinite(durationSeconds) || durationSeconds <= 0
    ) {
        throw new Error("Google Routes returned an invalid route.");
    }

    return {
        distanceKm,
        durationMinutes: durationSeconds / 60,
        provider: "GOOGLE_MAPS_ROUTES",
        fallbackUsed: false
    };
}

async function osrmRoute(origin, destination) {
    const url =
        "https://router.project-osrm.org/route/v1/driving/" +
        `${origin.longitude},${origin.latitude};` +
        `${destination.longitude},${destination.latitude}` +
        "?overview=false";

    const response = await fetch(url, {
        signal: AbortSignal.timeout(12000)
    });

    if (!response.ok) {
        throw new Error(`OSRM returned HTTP ${response.status}.`);
    }

    const payload = await response.json();
    const route = payload.routes?.[0];
    const distanceKm = Number(route?.distance) / 1000;
    const durationMinutes = Number(route?.duration) / 60;

    if (
        payload.code !== "Ok" ||
        !Number.isFinite(distanceKm) || distanceKm <= 0 ||
        !Number.isFinite(durationMinutes) || durationMinutes <= 0
    ) {
        throw new Error("OSRM returned an invalid route.");
    }

    return {
        distanceKm,
        durationMinutes,
        provider: "OSRM",
        fallbackUsed: true
    };
}

async function calculateWhatsAppRoadRoute(
    originInput,
    destinationInput,
    options = {}
) {
    const origin = validateCoordinatePair(
        originInput?.latitude ?? originInput?.lat,
        originInput?.longitude ?? originInput?.lng ?? originInput?.lon,
        "Pickup"
    );
    const destination = validateCoordinatePair(
        destinationInput?.latitude ?? destinationInput?.lat,
        destinationInput?.longitude ?? destinationInput?.lng ?? destinationInput?.lon,
        "Destination"
    );

    const apiKey = String(options.googleMapsApiKey || "").trim();
    let googleError = null;

    if (apiKey) {
        try {
            return await googleMapsRoute(origin, destination, apiKey);
        } catch (error) {
            googleError = error;
            console.warn("Google Routes unavailable; trying OSRM fallback:", error.message);
        }
    }

    try {
        const fallback = await osrmRoute(origin, destination);
        return {
            ...fallback,
            fallbackReason: googleError
                ? "GOOGLE_MAPS_UNAVAILABLE"
                : "GOOGLE_MAPS_NOT_CONFIGURED"
        };
    } catch (error) {
        console.error("All road-routing providers failed:", error.message);
        throw new Error(
            "We could not reliably calculate this road route. Please hand this request to our team for a manual quote."
        );
    }
}

module.exports = {
    googleMapsApiKey,
    validateCoordinatePair,
    calculateWhatsAppRoadRoute
};
