async function searchLocation(query) {
    if (!query || query.trim().length < 3) {
        return [];
    }

    const cleanQuery = query.trim();

    async function requestSearch(searchQuery) {
        const params = new URLSearchParams({
            format: "json",
            addressdetails: "1",
            limit: "8",
            countrycodes: "ng",
            q: searchQuery
        });

        const response = await fetch(
            "https://nominatim.openstreetmap.org/search?" +
            params.toString(),
            {
                headers: {
                    "Accept": "application/json"
                }
            }
        );

        if (!response.ok) {
            throw new Error("Location search failed");
        }

        return await response.json();
    }

    try {
        let results = await requestSearch(cleanQuery);

        if (results.length) {
            return results;
        }

        return await requestSearch(cleanQuery + ", Nigeria");
    } catch (error) {
        console.error("Location search error:", error);
        return [];
    }
}

async function reverseGeocode(latitude, longitude) {
    const lat = Number(latitude);
    const lon = Number(longitude);

    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180
    ) {
        throw new Error("Invalid GPS coordinates.");
    }

    const params = new URLSearchParams({
        format: "json",
        addressdetails: "1",
        lat: String(lat),
        lon: String(lon)
    });

    const response = await fetch(
        "https://nominatim.openstreetmap.org/reverse?" +
        params.toString(),
        {
            headers: {
                "Accept": "application/json"
            }
        }
    );

    if (!response.ok) {
        throw new Error("Reverse geocoding failed");
    }

    const result = await response.json();

    return {
        lat: lat,
        lon: lon,
        name: result.display_name || "Current Location",
        address: result.address || {},
        state: result.address?.state || "",
        country: result.address?.country || "",
        countryCode: result.address?.country_code || "",
        city:
            result.address?.city ||
            result.address?.town ||
            result.address?.municipality ||
            result.address?.village ||
            ""
    };
}

function getCurrentLocation(options = {}) {
    if (!navigator.geolocation) {
        return Promise.reject(
            new Error("Location is not supported on this device.")
        );
    }

    return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
            async position => {
                try {
                    const location = await reverseGeocode(
                        position.coords.latitude,
                        position.coords.longitude
                    );

                    location.source = "GPS";
                    location.accuracy =
                        Number.isFinite(position.coords.accuracy)
                            ? position.coords.accuracy
                            : null;

                    resolve(location);
                } catch (error) {
                    reject(error);
                }
            },
            error => {
                reject(error);
            },
            {
                enableHighAccuracy: true,
                timeout: options.timeout || 15000,
                maximumAge: options.maximumAge || 30000
            }
        );
    });
}

/*
    GOOGLE ROUTES PROTOTYPE

    Google Maps is deliberately opt-in. The application stays on
    its existing OSRM route provider until a Maps Demo Key or a
    production key is explicitly configured.

    Do not place a production server-side key in this browser file.
    Browser keys must be restricted to the required APIs and
    approved website referrers.
*/
function getMapsConfiguration() {
    return window.DREYPELLA_MAPS_CONFIG || {
        provider: "osrm",
        googleRoutesApiKey: "",
        allowOsrmFallback: false
    };
}

function decodeGooglePolyline(encoded) {
    if (typeof encoded !== "string" || !encoded) {
        return [];
    }

    const points = [];
    let index = 0;
    let latitude = 0;
    let longitude = 0;

    while (index < encoded.length) {
        let result = 0;
        let shift = 0;
        let byte;

        do {
            if (index >= encoded.length) {
                throw new Error("Invalid Google route polyline.");
            }
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);

        latitude += (result & 1) ? ~(result >> 1) : (result >> 1);

        result = 0;
        shift = 0;

        do {
            if (index >= encoded.length) {
                throw new Error("Invalid Google route polyline.");
            }
            byte = encoded.charCodeAt(index++) - 63;
            result |= (byte & 0x1f) << shift;
            shift += 5;
        } while (byte >= 0x20);

        longitude += (result & 1) ? ~(result >> 1) : (result >> 1);

        points.push([latitude / 1e5, longitude / 1e5]);
    }

    return points;
}

async function calculateGoogleDrivingRoute(
    pickupLat,
    pickupLon,
    destinationLat,
    destinationLon,
    apiKey
) {
    if (!apiKey) {
        throw new Error(
            "Google Routes is not configured. Add an eligible Maps Demo Key to the maps configuration."
        );
    }

    const response = await fetch(
        "https://routes.googleapis.com/directions/v2:computeRoutes",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Goog-Api-Key": apiKey,
                "X-Goog-FieldMask":
                    "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline"
            },
            body: JSON.stringify({
                origin: {
                    location: {
                        latLng: {
                            latitude: pickupLat,
                            longitude: pickupLon
                        }
                    }
                },
                destination: {
                    location: {
                        latLng: {
                            latitude: destinationLat,
                            longitude: destinationLon
                        }
                    }
                },
                travelMode: "DRIVE",
                routingPreference: "TRAFFIC_UNAWARE",
                computeAlternativeRoutes: false,
                languageCode: "en",
                units: "METRIC"
            })
        }
    );

    if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(
            "Google Routes request failed (" +
            response.status +
            "). " +
            detail.slice(0, 240)
        );
    }

    const data = await response.json();
    const route = data?.routes?.[0];
    const distanceMeters = Number(route?.distanceMeters);
    const durationSeconds = Number(
        String(route?.duration || "").replace(/s$/, "")
    );

    if (
        !route ||
        !Number.isFinite(distanceMeters) ||
        distanceMeters <= 0 ||
        !Number.isFinite(durationSeconds) ||
        durationSeconds <= 0
    ) {
        throw new Error("Google Routes returned no usable driving route.");
    }

    return {
        distanceKm: distanceMeters / 1000,
        durationMinutes: durationSeconds / 60,
        geometry: decodeGooglePolyline(
            route.polyline?.encodedPolyline || ""
        ),
        provider: "google-routes"
    };
}

async function calculateOsrmDrivingRoute(
    pickupLat,
    pickupLon,
    destinationLat,
    destinationLon
) {
    const osrmUrl =
        "https://router.project-osrm.org/route/v1/driving/" +
        pickupLon + "," + pickupLat + ";" +
        destinationLon + "," + destinationLat +
        "?overview=full&geometries=geojson";

    const response = await fetch(osrmUrl);

    if (!response.ok) {
        throw new Error("Route calculation failed.");
    }

    const data = await response.json();
    const route = data?.routes?.[0];

    if (!route || !Number.isFinite(Number(route.distance))) {
        throw new Error("Route unavailable.");
    }

    return {
        distanceKm: Number(route.distance) / 1000,
        durationMinutes: Number(route.duration) / 60,
        geometry: Array.isArray(route.geometry?.coordinates)
            ? route.geometry.coordinates
                .filter(point => Array.isArray(point) && point.length >= 2)
                .map(point => [Number(point[1]), Number(point[0])])
                .filter(point => point.every(Number.isFinite))
            : [],
        provider: "osrm"
    };
}

async function calculateRoute(pickup, destination, method) {
    if (!pickup || !destination) {
        throw new Error("Pickup and destination are required.");
    }

    const pickupLat = Number(pickup.lat);
    const pickupLon = Number(pickup.lon);
    const destinationLat = Number(destination.lat);
    const destinationLon = Number(destination.lon);

    if (
        !Number.isFinite(pickupLat) ||
        !Number.isFinite(pickupLon) ||
        !Number.isFinite(destinationLat) ||
        !Number.isFinite(destinationLon)
    ) {
        throw new Error("Invalid pickup or destination coordinates.");
    }

    const normalizedMethod = String(method || "DRIVER").toUpperCase();
    const mapsConfig = getMapsConfiguration();
    let drivingRoute;

    if (String(mapsConfig.provider || "osrm").toLowerCase() === "google") {
        try {
            drivingRoute = await calculateGoogleDrivingRoute(
                pickupLat,
                pickupLon,
                destinationLat,
                destinationLon,
                mapsConfig.googleRoutesApiKey
            );
        } catch (error) {
            if (mapsConfig.allowOsrmFallback !== true) {
                throw error;
            }

            console.warn(
                "Google Routes unavailable; using the configured OSRM fallback.",
                error
            );

            drivingRoute = await calculateOsrmDrivingRoute(
                pickupLat,
                pickupLon,
                destinationLat,
                destinationLon
            );
        }
    } else {
        drivingRoute = await calculateOsrmDrivingRoute(
            pickupLat,
            pickupLon,
            destinationLat,
            destinationLon
        );
    }

    /*
        Preserve the existing canonical-distance rule:
        all delivery methods use one driving route for distance
        and therefore use the same basis for the existing tariff.
    */
    let durationMinutes = drivingRoute.durationMinutes;

    /*
        Preserve existing method-specific ETA behaviour.
        Walker, bicycle and motorcycle ETAs continue to use
        Valhalla until separately validated against real journeys.
    */
    if (
        normalizedMethod === "WALKER" ||
        normalizedMethod === "BICYCLIST" ||
        normalizedMethod === "RIDER"
    ) {
        const costing =
            normalizedMethod === "WALKER"
                ? "pedestrian"
                : normalizedMethod === "BICYCLIST"
                    ? "bicycle"
                    : "motorcycle";

        const valhallaResponse = await fetch(
            "https://valhalla1.openstreetmap.de/route",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    locations: [
                        { lat: pickupLat, lon: pickupLon },
                        { lat: destinationLat, lon: destinationLon }
                    ],
                    costing,
                    units: "kilometers"
                })
            }
        );

        if (!valhallaResponse.ok) {
            throw new Error("Method-specific ETA calculation failed.");
        }

        const valhallaData = await valhallaResponse.json();
        const summary = valhallaData?.trip?.summary;

        if (
            !summary ||
            !Number.isFinite(Number(summary.time))
        ) {
            throw new Error("Method-specific ETA unavailable.");
        }

        durationMinutes = Number(summary.time) / 60;
    }

    return {
        distanceKm: drivingRoute.distanceKm,
        durationMinutes,
        geometry: drivingRoute.geometry,
        provider: drivingRoute.provider
    };
}

window.DreypellaLocation = {
    searchLocation,
    reverseGeocode,
    getCurrentLocation,
    calculateRoute,
    decodeGooglePolyline
};
