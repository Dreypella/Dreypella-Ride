const test = require("node:test");
const assert = require("node:assert/strict");
const {
    validateCoordinatePair,
    parseDurationSeconds,
    calculateWhatsAppRoadRoute
} = require("./whatsappRouting");

test("validates geographic coordinate pairs", () => {
    assert.deepEqual(
        validateCoordinatePair("6.85", "3.93", "Pickup"),
        { latitude: 6.85, longitude: 3.93 }
    );
    assert.throws(
        () => validateCoordinatePair(120, 3.93, "Pickup"),
        /coordinates are invalid/
    );
});

test("parses Google Routes duration strings", () => {
    assert.equal(parseDurationSeconds("900s"), 900);
    assert.equal(parseDurationSeconds("12.5s"), 12.5);
    assert.equal(parseDurationSeconds("invalid"), null);
});

test("uses Google Maps Routes when configured and available", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => ({
        ok: true,
        json: async () => ({
            routes: [{ distanceMeters: 12500, duration: "900s" }]
        })
    });

    try {
        const route = await calculateWhatsAppRoadRoute(
            { latitude: 6.85, longitude: 3.93 },
            { latitude: 7.38, longitude: 3.94 },
            { googleMapsApiKey: "test-key" }
        );

        assert.equal(route.distanceKm, 12.5);
        assert.equal(route.durationMinutes, 15);
        assert.equal(route.provider, "GOOGLE_MAPS_ROUTES");
        assert.equal(route.fallbackUsed, false);
    } finally {
        global.fetch = originalFetch;
    }
});

test("falls back to OSRM if Google Maps fails", async () => {
    const originalFetch = global.fetch;
    let calls = 0;
    global.fetch = async () => {
        calls += 1;
        if (calls === 1) return { ok: false, status: 503 };
        return {
            ok: true,
            json: async () => ({
                code: "Ok",
                routes: [{ distance: 18000, duration: 1200 }]
            })
        };
    };

    try {
        const route = await calculateWhatsAppRoadRoute(
            { latitude: 6.85, longitude: 3.93 },
            { latitude: 7.38, longitude: 3.94 },
            { googleMapsApiKey: "test-key" }
        );

        assert.equal(route.distanceKm, 18);
        assert.equal(route.provider, "OSRM");
        assert.equal(route.fallbackUsed, true);
        assert.equal(route.fallbackReason, "GOOGLE_MAPS_UNAVAILABLE");
        assert.equal(calls, 2);
    } finally {
        global.fetch = originalFetch;
    }
});

test("fails closed if every road-routing provider fails", async () => {
    const originalFetch = global.fetch;
    global.fetch = async () => ({ ok: false, status: 503 });

    try {
        await assert.rejects(
            calculateWhatsAppRoadRoute(
                { latitude: 6.85, longitude: 3.93 },
                { latitude: 7.38, longitude: 3.94 },
                { googleMapsApiKey: "test-key" }
            ),
            /manual quote/
        );
    } finally {
        global.fetch = originalFetch;
    }
});
