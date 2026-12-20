"use strict";

const assert = require("node:assert/strict");
const {
    distanceKm,
    nearestNeighbourOrder,
    calculateDirectDeliveryPrice,
    getRoadRoute,
    calculateDeliverySettlement,
    buildDirectRoute
} = require("./marketplaceRouting");

async function main() {
    const oneDegree = distanceKm(
        { latitude: 0, longitude: 0 },
        { latitude: 0, longitude: 1 }
    );
    assert.ok(oneDegree > 111 && oneDegree < 112, "Haversine distance should be approximately 111.2 km");

    assert.throws(
        () => distanceKm({ latitude: 91, longitude: 0 }, { latitude: 0, longitude: 0 }),
        /invalid|outside/i
    );

    const pickups = [
        { vendorId: "far", latitude: 0, longitude: 2 },
        { vendorId: "near", latitude: 0, longitude: 0.1 }
    ];
    const ordered = nearestNeighbourOrder(
        { latitude: 0, longitude: 0 },
        pickups
    );
    assert.equal(ordered[0].vendorId, "near", "Nearest pickup should be visited first");

    assert.throws(
        () => nearestNeighbourOrder({ latitude: 0, longitude: 0 }, []),
        /between 1 and 10/
    );

    let requestedUrl = "";
    const route = await getRoadRoute(
        [{ latitude: 6.5, longitude: 3.3 }, { latitude: 6.6, longitude: 3.4 }],
        async url => {
            requestedUrl = url;
            return {
                ok: true,
                json: async () => ({
                    code: "Ok",
                    routes: [{ distance: 12500, duration: 1800 }]
                })
            };
        }
    );
    assert.match(requestedUrl, /3\.3,6\.5;3\.4,6\.6/);
    assert.equal(route.distanceKm, 12.5);
    assert.equal(route.durationMinutes, 30);

    const planned = await buildDirectRoute({
        origin: { latitude: 6.5, longitude: 3.3 },
        pickups: [
            { vendorId: "vendor-a", latitude: 6.51, longitude: 3.31 },
            { vendorId: "vendor-b", latitude: 6.52, longitude: 3.32 }
        ],
        destination: { latitude: 6.6, longitude: 3.4 },
        fetchImpl: async () => ({
            ok: true,
            json: async () => ({
                code: "Ok",
                routes: [{ distance: 22000, duration: 3600 }]
            })
        })
    });
    assert.equal(planned.distanceKm, 22);
    assert.equal(planned.durationMinutes, 60);
    assert.equal(planned.orderedVendorIds.length, 2);

    const settlement = calculateDeliverySettlement({
        deliveryFee: 1000,
        partnerPercentage: 65,
        platformPercentage: 35
    });
    assert.equal(settlement.partnerEarnings, 650);
    assert.equal(settlement.platformEarnings, 350);

    const firstMile = calculateDeliverySettlement({
        deliveryFee: 1500,
        partnerPercentage: 65,
        platformPercentage: 35,
        firstMilePlan: { cost: 200, payer: "CUSTOMER" }
    });
    assert.equal(firstMile.firstMileCustomerPassThrough, 200);
    assert.equal(firstMile.finalMileBase, 1300);
    assert.equal(firstMile.partnerEarnings, 845);
    assert.equal(firstMile.platformEarnings, 455);

    assert.throws(
        () => calculateDeliverySettlement({
            deliveryFee: 1000,
            partnerPercentage: 65,
            platformPercentage: 30
        }),
        /total exactly 100/
    );


    const priceConfig = {
        baseDeliveryFare: 100,
        pricePerKm: 10,
        walkerDifferencePercentage: 0,
        riderDifferencePercentage: 0,
        vehicleDifferencePercentage: 0,
        minimumDeliveryFee: 100,
        maximumDeliveryFee: 0,
        extraWeightPerKg: 20,
        partnerPercentage: 65,
        platformPercentage: 35,
        walkerMaxWeightKg: 5,
        riderMaxWeightKg: 10,
        driverMaxWeightKg: 100,
        mediumPackageVolumeCm3: 1000,
        largePackageVolumeCm3: 5000,
        mediumPackageFee: 50,
        largePackageFee: 100
    };
    const priced = calculateDirectDeliveryPrice({
        distanceKm: 10,
        role: "rider",
        pricing: priceConfig,
        items: [{
            quantity: 1,
            packageWeightKg: 2,
            packageLengthCm: 10,
            packageWidthCm: 10,
            packageHeightCm: 10
        }]
    });
    assert.equal(priced.fee, 300, "Admin-configured pricing should calculate and round consistently");
    assert.throws(() => calculateDirectDeliveryPrice({
        distanceKm: 10,
        role: "rider",
        pricing: priceConfig,
        items: [{
            quantity: 1,
            packageWeightKg: 11,
            packageLengthCm: 10,
            packageWidthCm: 10,
            packageHeightCm: 10
        }]
    }), /exceeds the configured carrying capacity/i, "Lowercase partner roles must still enforce the correct capacity");

    console.log("Marketplace routing core tests passed.");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
