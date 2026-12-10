const admin = require("./firebase-admin-compat");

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

function isEligiblePartner(partner) {
    if (!partner || !ALLOWED_ROLES.includes(String(partner.role || "").toUpperCase())) {
        return false;
    }
    if (partner.accountStatus && String(partner.accountStatus).toUpperCase() !== "ACTIVE") {
        return false;
    }
    return partner.suspended !== true && partner.disabled !== true;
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
    if (!isEligiblePartner(partner)) {
        throw new Error("Your partner account is not currently eligible to update availability or tracking.");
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
            const freshPartnerSnap = await transaction.get(partnerRef);
            const activeQuery = db.collection("deliveries")
                .where("partnerId", "==", uid)
                .where("status", "in", ACTIVE_DELIVERY_STATUSES)
                .limit(1);
            const activeSnap = await transaction.get(activeQuery);
            const deliverySnap = deliveryRef
                ? await transaction.get(deliveryRef)
                : null;

            if (!freshPartnerSnap.exists || !isEligiblePartner(freshPartnerSnap.data())) {
                throw new Error("Your partner account is no longer eligible to update availability.");
            }
            if (!activeSnap.empty) {
                throw new Error("You cannot go offline while you have an active delivery. Complete the delivery first.");
            }
            if (deliveryRef && (
                !deliverySnap.exists ||
                deliverySnap.data().partnerId !== uid
            )) {
                throw new Error("You are not assigned to this delivery.");
            }

            if (deliveryRef) {
                transaction.update(deliveryRef, {
                    "tracking.active": false,
                    "tracking.isLive": false,
                    "tracking.lastUpdated": admin.firestore.FieldValue.serverTimestamp(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                });
            }

            transaction.set(locationRef, {
                partnerId: uid,
                role: freshPartnerSnap.data().role,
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

    const now = admin.firestore.FieldValue.serverTimestamp();
    const transactionResult = await db.runTransaction(async transaction => {
        const freshPartnerSnap = await transaction.get(partnerRef);
        const activeQuery = db.collection("deliveries")
            .where("partnerId", "==", uid)
            .where("status", "in", ACTIVE_DELIVERY_STATUSES)
            .limit(1);
        const activeSnap = deliveryRef
            ? null
            : await transaction.get(activeQuery);
        const deliverySnap = deliveryRef
            ? await transaction.get(deliveryRef)
            : null;

        if (!freshPartnerSnap.exists || !isEligiblePartner(freshPartnerSnap.data())) {
            throw new Error("Your partner account is no longer eligible to update availability.");
        }

        let hasActiveDelivery = !deliveryRef && !activeSnap.empty;
        if (deliveryRef) {
            const delivery = deliverySnap && deliverySnap.exists ? deliverySnap.data() : null;
            if (!canPartnerTrackDelivery(uid, delivery)) {
                throw new Error("You are not assigned to an active delivery.");
            }
            if (!isActiveDeliveryStatus(delivery.status)) {
                throw new Error("This delivery is no longer active.");
            }
            hasActiveDelivery = true;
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

        const effectiveAvailable = available && !hasActiveDelivery;
        transaction.set(locationRef, {
            partnerId: uid,
            role: freshPartnerSnap.data().role,
            online: true,
            available: effectiveAvailable,
            currentDeliveryId: deliveryId || null,
            latitude,
            longitude,
            accuracy,
            lastUpdated: now,
            updatedAt: now
        }, { merge: true });

        return { effectiveAvailable, hasActiveDelivery };
    });

    return {
        success: true,
        online: true,
        available: transactionResult.effectiveAvailable,
        activeDelivery: transactionResult.hasActiveDelivery
    };
}

module.exports = {
    updatePartnerLocation,
    isValidCoordinates,
    isActiveDeliveryStatus,
    isEligiblePartner,
    canPartnerTrackDelivery
};
