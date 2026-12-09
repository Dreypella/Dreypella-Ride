const admin = require("firebase-admin");

const db = admin.firestore();

const ALLOWED_ROLES = ["WALKER", "RIDER", "DRIVER"];
const ACTIVE_DELIVERY_STATUSES = ["PARTNER_ASSIGNED", "PICKED_UP", "IN_TRANSIT"];

function normalizeNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function isValidCoordinates(latitude, longitude) {
    return latitude !== null && longitude !== null &&
        latitude >= -90 && latitude <= 90 &&
        longitude >= -180 && longitude <= 180;
}

function isActiveDeliveryStatus(status) {
    return ACTIVE_DELIVERY_STATUSES.includes(String(status || "").toUpperCase());
}

function canPartnerTrackDelivery(partnerId, delivery) {
    return Boolean(
        partnerId &&
        delivery &&
        delivery.partnerId === partnerId &&
        isActiveDeliveryStatus(delivery.status)
    );
}

async function updatePartnerLocation(data, context) {
    if (!context || !context.auth || !context.auth.uid) {
        throw new Error("You must be logged in.");
    }

    const uid = context.auth.uid;
    const partnerRef = db.collection("users").doc(uid);
    const locationRef = db.collection("partnerLocations").doc(uid);
    const partnerSnap = await partnerRef.get();

    if (!partnerSnap.exists) {
        throw new Error("Partner account was not found.");
    }

    const partner = partnerSnap.data();
    if (!ALLOWED_ROLES.includes(partner.role)) {
        throw new Error("Only delivery partners can update delivery availability.");
    }
    if (partner.accountStatus && String(partner.accountStatus).toUpperCase() !== "ACTIVE") {
        throw new Error("Your partner account is not currently active.");
    }
    if (partner.suspended === true || partner.disabled === true) {
        throw new Error("Your partner account is not currently operational.");
    }

    const online = data?.online === true;
    const available = online && data?.available === true;
    const deliveryId = String(data?.deliveryId || "").trim();
    const deliveryRef = deliveryId ? db.collection("deliveries").doc(deliveryId) : null;
    const latitude = normalizeNumber(data?.latitude);
    const longitude = normalizeNumber(data?.longitude);
    const accuracy = normalizeNumber(data?.accuracy);
    const speed = normalizeNumber(data?.speed);
    const heading = normalizeNumber(data?.heading);

    if (online) {
        if (!isValidCoordinates(latitude, longitude)) {
            throw new Error("A valid GPS location is required while online.");
        }
    }

    if (!online) {
        await db.runTransaction(async transaction => {
            if (deliveryRef) {
                const deliverySnap = await transaction.get(deliveryRef);
                if (!deliverySnap.exists || deliverySnap.data().partnerId !== uid) {
                    throw new Error("You are not assigned to this delivery.");
                }
                transaction.update(deliveryRef, {
                    "tracking.active": false,
                    "tracking.isLive": false,
                    "tracking.lastUpdated": admin.firestore.FieldValue.serverTimestamp(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                });
            }
            transaction.set(locationRef, {
                partnerId: uid,
                role: partner.role,
                online: false,
                available: false,
                currentDeliveryId: null,
                latitude: null,
                longitude: null,
                accuracy: null,
                lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
        });

        return { success: true, online: false, available: false };
    }

    let hasActiveDelivery = false;
    if (deliveryRef) {
        const deliverySnap = await deliveryRef.get();
        const delivery = deliverySnap.exists ? deliverySnap.data() : null;
        if (!canPartnerTrackDelivery(uid, delivery)) {
            throw new Error("You are not assigned to an active delivery.");
        }
        if (!ACTIVE_DELIVERY_STATUSES.includes(String(delivery.status || "").toUpperCase())) {
            throw new Error("Live tracking is only available for an active assigned delivery.");
        }
        hasActiveDelivery = true;
    } else {
        const activeSnapshot = await db.collection("deliveries")
            .where("partnerId", "==", uid)
            .where("status", "in", ACTIVE_DELIVERY_STATUSES)
            .limit(1)
            .get();
        hasActiveDelivery = !activeSnapshot.empty;
    }

    const effectiveAvailable = available && !hasActiveDelivery;
    const now = admin.firestore.FieldValue.serverTimestamp();

    await db.runTransaction(async transaction => {
        if (deliveryRef) {
            const deliverySnap = await transaction.get(deliveryRef);
            const delivery = deliverySnap.exists ? deliverySnap.data() : null;
            if (!canPartnerTrackDelivery(uid, delivery)) {
                throw new Error("You are not assigned to an active delivery.");
            }
            if (!ACTIVE_DELIVERY_STATUSES.includes(String(delivery.status || "").toUpperCase())) {
                throw new Error("This delivery is no longer active.");
            }
            transaction.update(deliveryRef, {
                tracking: {
                    ...(delivery.tracking || {}),
                    active: true,
                    isLive: true,
                    latitude,
                    longitude,
                    accuracy,
                    speed,
                    heading,
                    partnerId: uid,
                    lastUpdated: now
                },
                updatedAt: now
            });
        }

        transaction.set(locationRef, {
            partnerId: uid,
            role: partner.role,
            online: true,
            available: effectiveAvailable,
            currentDeliveryId: deliveryId || null,
            latitude,
            longitude,
            accuracy,
            lastUpdated: now,
            updatedAt: now
        }, { merge: true });
    });

    return {
        success: true,
        online: true,
        available: effectiveAvailable,
        activeDelivery: hasActiveDelivery
    };
}

module.exports = {
    updatePartnerLocation,
    isValidCoordinates,
    isActiveDeliveryStatus,
    canPartnerTrackDelivery
};
