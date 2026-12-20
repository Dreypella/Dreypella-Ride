"use strict";

const EARTH_RADIUS_KM = 6371;
const MAX_PICKUPS = 10;
const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving/";

function number(value, label, minimum = 0) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < minimum) {
        throw new Error(label + " is missing or invalid.");
    }
    return parsed;
}

function coordinate(value, label) {
    const latitude = number(value?.latitude ?? value?.lat, label + " latitude", -90);
    const longitude = number(value?.longitude ?? value?.lon, label + " longitude", -180);
    if (latitude > 90 || longitude > 180) throw new Error(label + " coordinates are outside the valid range.");
    return { latitude, longitude };
}

function distanceKm(a, b) {
    const radians = degrees => degrees * Math.PI / 180;
    const first = coordinate(a, "First point");
    const second = coordinate(b, "Second point");
    const dLat = radians(second.latitude - first.latitude);
    const dLon = radians(second.longitude - first.longitude);
    const value = Math.sin(dLat / 2) ** 2
        + Math.cos(radians(first.latitude)) * Math.cos(radians(second.latitude)) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function nearestNeighbourOrder(origin, pickups) {
    if (!Array.isArray(pickups) || pickups.length < 1 || pickups.length > MAX_PICKUPS) {
        throw new Error("Direct fulfilment requires between 1 and 10 vendor pickups.");
    }
    const remaining = pickups.map((pickup, index) => ({ ...pickup, _index: index }));
    const ordered = [];
    let current = coordinate(origin, "Assigned partner origin");
    while (remaining.length) {
        remaining.sort((a, b) => distanceKm(current, a) - distanceKm(current, b));
        const next = remaining.shift();
        ordered.push(next);
        current = coordinate(next, "Vendor pickup");
    }
    return ordered;
}

function routeLength(points) {
    let total = 0;
    for (let index = 1; index < points.length; index += 1) total += distanceKm(points[index - 1], points[index]);
    return total;
}

function twoOpt(origin, ordered, destination) {
    let best = [...ordered];
    const full = list => [origin, ...list, destination];
    let bestDistance = routeLength(full(best));
    let improved = true;
    let rounds = 0;
    while (improved && rounds < 50) {
        improved = false;
        rounds += 1;
        for (let start = 0; start < best.length - 1; start += 1) {
            for (let end = start + 1; end < best.length; end += 1) {
                const candidate = [...best.slice(0, start), ...best.slice(start, end + 1).reverse(), ...best.slice(end + 1)];
                const candidateDistance = routeLength(full(candidate));
                if (candidateDistance + 0.000001 < bestDistance) {
                    best = candidate;
                    bestDistance = candidateDistance;
                    improved = true;
                }
            }
        }
    }
    return best;
}

async function getRoadRoute(points, fetchImpl = globalThis.fetch) {
    if (typeof fetchImpl !== "function") throw new Error("Road-route service is unavailable.");
    if (!Array.isArray(points) || points.length < 2) throw new Error("At least two route points are required.");
    const path = points.map(point => {
        const value = coordinate(point, "Route point");
        return value.longitude + "," + value.latitude;
    }).join(";");
    const response = await fetchImpl(OSRM_BASE_URL + path + "?overview=false&steps=false", {
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error("Road-route service could not calculate this route.");
    const result = await response.json();
    const route = result?.code === "Ok" ? result.routes?.[0] : null;
    if (!route || !Number.isFinite(Number(route.distance)) || !Number.isFinite(Number(route.duration))) {
        throw new Error("No valid road route was found. Use a manual delivery quote.");
    }
    return {
        distanceKm: Number(route.distance) / 1000,
        durationMinutes: Number(route.duration) / 60
    };
}

function calculateDirectDeliveryPrice({ distanceKm: km, items, role, pricing }) {
    const normalizedRole = String(role || "").toUpperCase();
    const methodKey = ({
        WALKER: "walkerDifferencePercentage",
        RIDER: "riderDifferencePercentage",
        DRIVER: "vehicleDifferencePercentage"
    })[normalizedRole];
    if (!methodKey) throw new Error("The assigned partner role is not supported for direct Marketplace fulfilment.");
    const base = number(pricing.baseDeliveryFare, "Base delivery fare");
    const perKm = number(pricing.pricePerKm, "Price per kilometre");
    const discount = number(pricing[methodKey], "Partner delivery rate");
    const minimum = number(pricing.minimumDeliveryFee, "Minimum delivery fee");
    const maximum = number(pricing.maximumDeliveryFee, "Maximum delivery fee");
    const weightRate = number(pricing.extraWeightPerKg, "Extra weight rate");
    const partnerPercentage = number(pricing.partnerPercentage, "Partner revenue percentage");
    const platformPercentage = number(pricing.platformPercentage, "Platform revenue percentage");
    if (discount > 100 || partnerPercentage <= 0 || partnerPercentage > 100 || platformPercentage > 100 || Math.abs(partnerPercentage + platformPercentage - 100) > 0.0001) {
        throw new Error("Delivery pricing percentages are not configured correctly.");
    }
    if (!Number.isFinite(km) || km <= 0) throw new Error("The calculated road distance is invalid.");
    if (!Array.isArray(items) || !items.length) throw new Error("Product package details are unavailable.");

    let totalWeightKg = 0;
    let totalVolumeCm3 = 0;
    for (const item of items) {
        const quantity = number(item.quantity, "Product quantity", 1);
        const weight = number(item.packageWeightKg, "Vendor package weight", 0.000001);
        const length = number(item.packageLengthCm, "Vendor package length", 0.000001);
        const width = number(item.packageWidthCm, "Vendor package width", 0.000001);
        const height = number(item.packageHeightCm, "Vendor package height", 0.000001);
        totalWeightKg += weight * quantity;
        totalVolumeCm3 += length * width * height * quantity;
    }

    const walkerCapacity = normalizedRole === "WALKER" ? number(pricing.walkerMaxWeightKg, "Walker package capacity", 0.000001) : Infinity;
    const riderCapacity = normalizedRole === "RIDER" ? number(pricing.riderMaxWeightKg, "Rider package capacity", 0.000001) : Infinity;
    const driverCapacity = normalizedRole === "DRIVER" ? number(pricing.driverMaxWeightKg, "Driver package capacity", 0.000001) : Infinity;
    const maxWeightKg = Math.min(walkerCapacity, riderCapacity, driverCapacity);
    if (totalWeightKg > maxWeightKg) throw new Error("This order exceeds the configured carrying capacity of the selected partner. Use a suitable partner or manual quote.");

    const mediumThreshold = number(pricing.mediumPackageVolumeCm3, "Medium package volume threshold", 0.000001);
    const largeThreshold = number(pricing.largePackageVolumeCm3, "Large package volume threshold", mediumThreshold);
    const mediumFee = number(pricing.mediumPackageFee, "Medium package fee");
    const largeFee = number(pricing.largePackageFee, "Large package fee");
    const extraWeight = Math.max(0, totalWeightKg - 1) * weightRate;
    const sizeFee = totalVolumeCm3 >= largeThreshold ? largeFee : totalVolumeCm3 >= mediumThreshold ? mediumFee : 0;
    const raw = (base + km * perKm + extraWeight + sizeFee) * (1 - discount / 100);
    const bounded = Math.min(maximum > 0 ? maximum : raw, Math.max(minimum, raw));
    const fee = Math.ceil(bounded / 50) * 50;
    if (!Number.isFinite(fee) || fee <= 0) throw new Error("The calculated delivery fee is invalid.");
    return { fee, totalWeightKg, totalVolumeCm3, sizeFee, extraWeightFee: extraWeight, partnerPercentage, platformPercentage };
}

function calculateDeliverySettlement({ deliveryFee, partnerPercentage, platformPercentage, firstMilePlan = null }) {
    const roundMoney = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
    const fee = number(deliveryFee, "Delivery fee", 0.000001);
    const partnerShare = number(partnerPercentage, "Partner revenue percentage");
    const platformShare = number(platformPercentage, "Platform revenue percentage");
    if (partnerShare <= 0 || partnerShare > 100 || platformShare > 100 || Math.abs(partnerShare + platformShare - 100) > 0.0001) {
        throw new Error("Delivery revenue percentages must total exactly 100 percent.");
    }
    const firstMileCost = firstMilePlan ? number(firstMilePlan.cost, "First-mile cost", 0.000001) : 0;
    const firstMilePayer = String(firstMilePlan?.payer || "").toUpperCase();
    if (firstMilePlan && !["CUSTOMER", "VENDOR", "DREYPELLA"].includes(firstMilePayer)) {
        throw new Error("First-mile cost payer is invalid.");
    }
    const customerPassThrough = firstMilePayer === "CUSTOMER" ? firstMileCost : 0;
    if (customerPassThrough >= fee) throw new Error("Final-mile delivery fee is invalid after first-mile pass-through.");
    const finalMileBase = roundMoney(fee - customerPassThrough);
    const partnerEarnings = roundMoney(finalMileBase * partnerShare / 100);
    const platformGrossEarnings = roundMoney(finalMileBase - partnerEarnings);
    const platformFirstMileExpense = firstMilePayer === "DREYPELLA" ? firstMileCost : 0;
    const platformEarnings = roundMoney(platformGrossEarnings - platformFirstMileExpense);
    return {
        deliveryFee: fee,
        firstMileCost,
        firstMilePayer: firstMilePlan ? firstMilePayer : null,
        firstMileCustomerPassThrough: customerPassThrough,
        finalMileBase,
        partnerPercentage: partnerShare,
        partnerEarnings,
        platformPercentage: platformShare,
        platformGrossEarnings,
        platformFirstMileExpense,
        platformEarnings
    };
}

async function buildDirectRoute({ origin, pickups, destination, fetchImpl }) {
    const start = coordinate(origin, "Assigned partner origin");
    const end = coordinate(destination, "Customer destination");
    const nearest = nearestNeighbourOrder(start, pickups);
    const optimized = twoOpt(start, nearest, end);
    const points = [start, ...optimized.map(item => coordinate(item, "Vendor pickup")), end];
    const road = await getRoadRoute(points, fetchImpl);
    return {
        orderedVendorIds: optimized.map(item => String(item.vendorId)),
        orderedVendorNames: optimized.map(item => String(item.vendorName || "Vendor")),
        distanceKm: road.distanceKm,
        durationMinutes: road.durationMinutes
    };
}

module.exports = {
    distanceKm,
    nearestNeighbourOrder,
    twoOpt,
    getRoadRoute,
    calculateDirectDeliveryPrice,
    calculateDeliverySettlement,
    buildDirectRoute
};
