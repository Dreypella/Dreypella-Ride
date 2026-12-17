"use strict";

const admin = require("./firebase-admin-compat");
const db = admin.firestore();

const ACTIVE_TRIP_STATUSES = new Set(["AVAILABLE", "IN_PROGRESS", "ACTIVE"]);
const LOCATION_FRESHNESS_MS = 2 * 60 * 1000;

function normalizeCoordinate(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < min || number > max) return null;
    return number;
}

function isEligibleDriver(user) {
    return Boolean(
        user &&
        String(user.role || "").toUpperCase() === "DRIVER" &&
        (!user.accountStatus || String(user.accountStatus).toUpperCase() === "ACTIVE") &&
        user.suspended !== true &&
        user.disabled !== true
    );
}

function findAssignedGroup(trip, groupId, driverId) {
    const groups = Array.isArray(trip && trip.groups) ? trip.groups : [];
    return groups.find(group =>
        String(group.groupId || "") === groupId &&
        String(group.driverId || "") === driverId
    ) || null;
}

function locationDocumentId(tripId, groupId) {
    return encodeURIComponent(tripId) + "__" + encodeURIComponent(groupId);
}

function timestampMillis(value) {
    if (value && typeof value.toMillis === "function") return value.toMillis();
    if (value instanceof Date) return value.getTime();
    const parsed = value ? new Date(value).getTime() : NaN;
    return Number.isFinite(parsed) ? parsed : null;
}

async function updateRideDriverLocation(data, context) {
    const uid = context && context.auth && context.auth.uid;
    if (!uid) throw new Error("You must be logged in as the assigned driver.");

    const tripId = String(data?.tripId || "").trim();
    const groupId = String(data?.groupId || "").trim();
    const latitude = normalizeCoordinate(data?.latitude, -90, 90);
    const longitude = normalizeCoordinate(data?.longitude, -180, 180);
    const accuracy = data?.accuracy == null ? null : Number(data.accuracy);
    const speed = data?.speed == null ? null : Number(data.speed);
    const heading = data?.heading == null ? null : Number(data.heading);

    if (!tripId || !groupId) throw new Error("Trip and group references are required.");
    if (latitude === null || longitude === null) throw new Error("Valid GPS coordinates are required.");
    if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000)) {
        throw new Error("GPS accuracy is invalid.");
    }
    if (speed !== null && (!Number.isFinite(speed) || speed < 0 || speed > 150)) {
        throw new Error("GPS speed is invalid.");
    }
    if (heading !== null && (!Number.isFinite(heading) || heading < 0 || heading > 360)) {
        throw new Error("GPS heading is invalid.");
    }

    const userRef = db.collection("users").doc(uid);
    const tripRef = db.collection("trips").doc(tripId);
    const locationRef = db.collection("rideDriverLocations").doc(locationDocumentId(tripId, groupId));

    await db.runTransaction(async transaction => {
        const [userSnapshot, tripSnapshot] = await Promise.all([
            transaction.get(userRef),
            transaction.get(tripRef)
        ]);

        if (!userSnapshot.exists || !isEligibleDriver(userSnapshot.data())) {
            throw new Error("Your driver account is not active.");
        }
        if (!tripSnapshot.exists) throw new Error("Assigned trip was not found.");

        const trip = tripSnapshot.data();
        if (!ACTIVE_TRIP_STATUSES.has(String(trip.status || "").toUpperCase())) {
            throw new Error("Live location sharing is not available for this trip status.");
        }

        const assignedGroup = findAssignedGroup(trip, groupId, uid);
        if (!assignedGroup) {
            throw new Error("You are not the assigned driver for this trip group.");
        }

        transaction.set(locationRef, {
            tripId,
            groupId,
            driverId: uid,
            driverName: assignedGroup.driverName || userSnapshot.data().fullName || userSnapshot.data().name || "Driver",
            vehicle: assignedGroup.vehicle || null,
            latitude,
            longitude,
            accuracy,
            speed: Number.isFinite(speed) ? speed : null,
            heading: Number.isFinite(heading) ? heading : null,
            isLive: true,
            lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
    });

    return { success: true, tripId, groupId, isLive: true };
}

async function stopRideDriverTracking(data, context) {
    const uid = context && context.auth && context.auth.uid;
    if (!uid) throw new Error("You must be logged in as the assigned driver.");

    const tripId = String(data?.tripId || "").trim();
    const groupId = String(data?.groupId || "").trim();
    if (!tripId || !groupId) throw new Error("Trip and group references are required.");

    const userRef = db.collection("users").doc(uid);
    const tripRef = db.collection("trips").doc(tripId);
    const locationRef = db.collection("rideDriverLocations").doc(locationDocumentId(tripId, groupId));

    await db.runTransaction(async transaction => {
        const [userSnapshot, tripSnapshot, locationSnapshot] = await Promise.all([
            transaction.get(userRef),
            transaction.get(tripRef),
            transaction.get(locationRef)
        ]);

        if (!userSnapshot.exists || !isEligibleDriver(userSnapshot.data())) {
            throw new Error("Your driver account is not active.");
        }
        if (!tripSnapshot.exists || !findAssignedGroup(tripSnapshot.data(), groupId, uid)) {
            throw new Error("You are not assigned to this trip group.");
        }
        if (locationSnapshot.exists && locationSnapshot.data().driverId !== uid) {
            throw new Error("You cannot stop another driver's location sharing.");
        }

        transaction.set(locationRef, {
            tripId,
            groupId,
            driverId: uid,
            isLive: false,
            stoppedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
    });

    return { success: true, tripId, groupId, isLive: false };
}

async function getRideDriverLocation(data, context) {
    const uid = context && context.auth && context.auth.uid;
    if (!uid) throw new Error("You must be logged in to track your ride.");

    const bookingId = String(data?.bookingId || "").trim();
    if (!bookingId) throw new Error("Ride booking reference is required.");

    const bookingRef = db.collection("rideBookings").doc(bookingId);
    const bookingSnapshot = await bookingRef.get();
    if (!bookingSnapshot.exists) throw new Error("Ride booking was not found.");

    const booking = bookingSnapshot.data();
    const routeDetails = {
        pickup: booking.gatheringPoint || booking.fromCity || booking.from || "Pickup",
        destination: booking.finalDestination || booking.toCity || booking.to || "Destination"
    };
    if ((booking.userId || booking.customerId) !== uid) {
        throw new Error("You cannot view another customer's ride tracking.");
    }
    if (booking.paymentStatus !== "PAID" || !["CONFIRMED", "IN_PROGRESS"].includes(String(booking.status || "").toUpperCase())) {
        throw new Error("Live tracking is available only for confirmed, paid ride bookings.");
    }

    const tripId = String(booking.tripId || "").trim();
    const groupId = String(booking.groupId || "").trim();
    if (!tripId || !groupId) {
        return {
            success: true,
            trackingAvailable: false,
            ...routeDetails,
            message: "The trip group details are not available."
        };
    }

    const tripSnapshot = await db.collection("trips").doc(tripId).get();
    if (!tripSnapshot.exists) {
        return {
            success: true,
            trackingAvailable: false,
            ...routeDetails,
            message: "The assigned trip is no longer available."
        };
    }

    const trip = tripSnapshot.data();
    if (!ACTIVE_TRIP_STATUSES.has(String(trip.status || "").toUpperCase())) {
        return {
            success: true,
            trackingAvailable: false,
            ...routeDetails,
            message: "This trip is no longer active."
        };
    }
    const groups = Array.isArray(trip.groups) ? trip.groups : [];
    const assignedGroup = groups.find(group => String(group.groupId || "") === groupId);
    const driverId = String(assignedGroup && assignedGroup.driverId || "").trim();

    if (!driverId) {
        return {
            success: true,
            trackingAvailable: false,
            ...routeDetails,
            message: "A driver has not been assigned to this ride group yet."
        };
    }

    const locationSnapshot = await db.collection("rideDriverLocations")
        .doc(locationDocumentId(tripId, groupId))
        .get();

    if (!findAssignedGroup(trip, groupId, driverId)) {
        return {
            success: true,
            trackingAvailable: false,
            ...routeDetails,
            message: "The assigned driver details are not currently available."
        };
    }

    if (!locationSnapshot.exists || locationSnapshot.data().driverId !== driverId) {
        return {
            success: true,
            trackingAvailable: true,
            ...routeDetails,
            isLive: false,
            driverName: assignedGroup.driverName || booking.driverName || null,
            vehicle: assignedGroup.vehicle || booking.vehicle || null,
            message: "Your driver has not started live location sharing yet."
        };
    }

    const location = locationSnapshot.data();
    const lastUpdatedMs = timestampMillis(location.lastUpdated);
    const locationAge = lastUpdatedMs === null ? null : Date.now() - lastUpdatedMs;
    const isFresh = locationAge !== null && locationAge >= 0 && locationAge <= LOCATION_FRESHNESS_MS;
    const isLive = location.isLive === true && isFresh;

    return {
        success: true,
        trackingAvailable: true,
        ...routeDetails,
        isLive,
        driverName: location.driverName || assignedGroup.driverName || booking.driverName || null,
        vehicle: location.vehicle || assignedGroup.vehicle || booking.vehicle || null,
        latitude: isLive ? location.latitude : null,
        longitude: isLive ? location.longitude : null,
        accuracy: isLive ? location.accuracy : null,
        speed: isLive ? location.speed : null,
        heading: isLive ? location.heading : null,
        lastUpdated: lastUpdatedMs,
        message: isLive
            ? "Live driver location is available."
            : "The last driver location is stale or sharing has stopped."
    };
}

module.exports = {
    normalizeCoordinate,
    isEligibleDriver,
    findAssignedGroup,
    locationDocumentId,
    updateRideDriverLocation,
    stopRideDriverTracking,
    getRideDriverLocation
};
