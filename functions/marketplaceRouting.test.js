"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    distanceKm,
    nearestNeighbourOrder,
    twoOpt,
    getRoadRoute,
    calculateDirectDeliveryPrice,
    buildDirectRoute
} = require("./marketplaceRouting");

const origin = { latitude: 7.85, longitude: 3.93 };
const pickups = [
    { vendorId: "v1", vendorName: "Vendor One", latitude: 7.86, longitude: 3.94 },
    { vendorId: "v2", vendorName: "Vendor Two", latitude: 7.87, longitude: 3.95 },
    { vendorId: "v3", vendorName: "Vendor Three", latitude: 7.84, longitude: 3.92 }
];
const destination = { latitude: 7.88, longitude: 3.96 };

test("distance calculation returns a positive finite value", () => {
    const distance = distanceKm(origin, destination);
    assert.ok(Number.isFinite(distance));
    assert.ok(distance > 0);
});

test("nearest-neighbour route contains every vendor exactly once", () => {
    const ordered = nearestNeighbourOrder(origin, pickups);
    assert.equal(ordered.length, pickups.length);
    assert.deepEqual(new Set(ordered.map(item => item.vendorId)), new Set(["v1", "v2", "v3"]));
});

test("two-opt never worsens the route distance", () => {
    const initial = nearestNeighbourOrder(origin, pickups);
    const optimized = twoOpt(origin, initial, destination);
    const routeDistance = items => {
        const points = [origin, ...items, destination];
        return points.slice(1).reduce((sum, point, index) => sum + distanceKm(points[index], point), 0);
    };
    assert.ok(routeDistance(optimized) <= routeDistance(initial) + 0.000001);
});

test("road route reads OSRM response and converts metres/seconds", async () => {
    const fakeFetch = async () => ({
        ok: true,
        json: async () => ({ code: "Ok", routes: [{ distance: 12500, duration: 1800 }] })
    });
    const route = await getRoadRoute([origin, destination], fakeFetch);
    assert.equal(route.distanceKm, 12.5);
    assert.equal(route.durationMinutes, 30);
});

test("road route fails closed when route provider fails", async () => {
    await assert.rejects(
        getRoadRoute([origin, destination], async () => ({ ok: false, json: async () => ({}) })),
        /could not calculate/
    );
});

test("direct pricing uses configured base, distance, weight and partner split", () => {
    const price = calculateDirectDeliveryPrice({
        distanceKm: 10,
        role: "RIDER",
        items: [{
            quantity: 1,
            packageWeightKg: 2,
            packageLengthCm: 20,
            packageWidthCm: 20,
            packageHeightCm: 20
        }],
        pricing: {
            baseDeliveryFare: 500,
            pricePerKm: 100,
            riderDifferencePercentage: 0,
            minimumDeliveryFee: 100,
            maximumDeliveryFee: 10000,
            extraWeightPerKg: 50,
            mediumPackageFee: 100,
            largePackageFee: 250,
            mediumPackageVolumeCm3: 5000,
            largePackageVolumeCm3: 10000,
            riderMaxWeightKg: 10,
            partnerPercentage: 65,
            platformPercentage: 35
        }
    });
    assert.equal(price.fee, 1650);
    assert.equal(price.partnerPercentage, 65);
    assert.equal(price.platformPercentage, 35);
});

test("direct pricing rejects missing vendor package dimensions", () => {
    assert.throws(() => calculateDirectDeliveryPrice({
        distanceKm: 10,
        role: "RIDER",
        items: [{ quantity: 1 }],
        pricing: {
            baseDeliveryFare: 500,
            pricePerKm: 100,
            riderDifferencePercentage: 0,
            minimumDeliveryFee: 100,
            maximumDeliveryFee: 10000,
            extraWeightPerKg: 50,
            mediumPackageFee: 100,
            largePackageFee: 250,
            mediumPackageVolumeCm3: 5000,
            largePackageVolumeCm3: 10000,
            riderMaxWeightKg: 10,
            partnerPercentage: 65,
            platformPercentage: 35
        }
    }), /Vendor package weight/);
});

test("hub first-mile customer pass-through is excluded from partner percentage split", () => {
    const settlement = require("./marketplaceRouting").calculateDeliverySettlement({
        deliveryFee: 3000,
        partnerPercentage: 65,
        platformPercentage: 35,
        firstMilePlan: { cost: 500, payer: "CUSTOMER" }
    });
    assert.equal(settlement.finalMileBase, 2500);
    assert.equal(settlement.firstMileCustomerPassThrough, 500);
    assert.equal(settlement.partnerEarnings, 1625);
    assert.equal(settlement.platformEarnings, 875);
});

test("Dreypella-paid hub first-mile cost is tracked as a platform expense", () => {
    const settlement = require("./marketplaceRouting").calculateDeliverySettlement({
        deliveryFee: 2500,
        partnerPercentage: 65,
        platformPercentage: 35,
        firstMilePlan: { cost: 400, payer: "DREYPELLA" }
    });
    assert.equal(settlement.partnerEarnings, 1625);
    assert.equal(settlement.platformGrossEarnings, 875);
    assert.equal(settlement.platformFirstMileExpense, 400);
    assert.equal(settlement.platformEarnings, 475);
});

test("delivery settlement rejects a zero partner revenue share", () => {
    assert.throws(() => require("./marketplaceRouting").calculateDeliverySettlement({
        deliveryFee: 1000,
        partnerPercentage: 0,
        platformPercentage: 100
    }), /percentages must total exactly 100 percent/);
});

test("hub first-mile cost cannot be silently treated as free", () => {
    assert.throws(() => require("./marketplaceRouting").calculateDeliverySettlement({
        deliveryFee: 3000,
        partnerPercentage: 65,
        platformPercentage: 35,
        firstMilePlan: { cost: 0, payer: "CUSTOMER" }
    }), /First-mile cost/);
});

test("optimized direct route includes every pickup and ends at customer", async () => {
    const fakeFetch = async () => ({
        ok: true,
        json: async () => ({ code: "Ok", routes: [{ distance: 30000, duration: 3600 }] })
    });
    const route = await buildDirectRoute({ origin, pickups, destination, fetchImpl: fakeFetch });
    assert.equal(route.orderedVendorIds.length, 3);
    assert.equal(new Set(route.orderedVendorIds).size, 3);
    assert.equal(route.distanceKm, 30);
    assert.equal(route.durationMinutes, 60);
});
