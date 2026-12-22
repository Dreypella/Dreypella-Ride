"use strict";

const crypto = require("crypto");
const admin = require("./firebase-admin-compat");
const { FieldValue } = require("firebase-admin/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");

const db = admin.firestore();

function requireUid(request) {
    if (!request.auth || !request.auth.uid) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    return request.auth.uid;
}

function tokenDocumentId(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

exports.registerPushToken = onCall(async request => {
    const uid = requireUid(request);
    const token = String(request.data?.token || "").trim();
    if (token.length < 50 || token.length > 4096) {
        throw new HttpsError("invalid-argument", "The push token is invalid.");
    }
    const ref = db.collection("pushTokens").doc(tokenDocumentId(token));
    await ref.set({
        userId: uid,
        token,
        platform: String(request.data?.platform || "web").slice(0, 20),
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp()
    }, { merge: true });
    return { success: true };
});

exports.removePushToken = onCall(async request => {
    const uid = requireUid(request);
    const token = String(request.data?.token || "").trim();
    if (!token) throw new HttpsError("invalid-argument", "A push token is required.");
    const ref = db.collection("pushTokens").doc(tokenDocumentId(token));
    const snapshot = await ref.get();
    if (snapshot.exists && snapshot.data().userId === uid) {
        await ref.delete();
    }
    return { success: true };
});

exports.sendPushForNotification = onDocumentCreated("notifications/{notificationId}", async event => {
    const notification = event.data?.data();
    if (!notification || !notification.userId) return null;

    const snapshot = await db.collection("pushTokens")
        .where("userId", "==", String(notification.userId))
        .limit(500)
        .get();
    if (snapshot.empty) return null;

    const title = String(notification.title || notification.type || "Dreypella Ride").slice(0, 120);
    const body = String(notification.message || notification.body || "You have a new update.").slice(0, 500);
    const data = {
        notificationId: String(event.params.notificationId),
        type: String(notification.type || "GENERAL").slice(0, 80),
        url: String(notification.url || "./notifications.html").slice(0, 500),
        title,
        body
    };
    const docs = snapshot.docs;
    for (let start = 0; start < docs.length; start += 500) {
        const batch = docs.slice(start, start + 500);
        const tokenDocs = batch.filter(doc => String(doc.data().token || "").length > 0);
        const tokens = tokenDocs.map(doc => String(doc.data().token));
        if (!tokens.length) continue;
        const response = await admin.messaging().sendEachForMulticast({
            tokens,
            notification: { title, body },
            data,
        });
        const deletions = [];
        response.responses.forEach((result, index) => {
            if (!result.success && [
                "messaging/invalid-registration-token",
                "messaging/registration-token-not-registered"
            ].includes(result.error?.code)) {
                deletions.push(tokenDocs[index].ref.delete());
            }
        });
        await Promise.all(deletions);
    }
    return null;
});


function notificationId(eventId, userId, type) {
    return crypto.createHash("sha256")
        .update(String(eventId) + "|" + String(userId) + "|" + String(type))
        .digest("hex");
}

async function createEventNotification(event, userId, type, title, message, url) {
    if (!userId) return;
    const ref = db.collection("notifications").doc(notificationId(event.id, userId, type));
    try {
        await ref.create({
            userId: String(userId),
            type: String(type).slice(0, 80),
            title: String(title).slice(0, 120),
            message: String(message).slice(0, 500),
            url: String(url || "./notifications.html").slice(0, 500),
            read: false,
            createdAt: FieldValue.serverTimestamp()
        });
    } catch (error) {
        if (error.code === 6 || error.code === "already-exists") return;
        throw error;
    }
}

async function notifyMany(event, userIds, type, title, message) {
    const ids = [...new Set((userIds || []).filter(Boolean).map(String))];
    await Promise.all(ids.map(uid => createEventNotification(event, uid, type, title, message)));
}

function isSuccessfulPaymentStatus(value) {
    return ["PAID", "SUCCESS", "SUCCEEDED", "COMPLETED"].includes(String(value || "").toUpperCase());
}

function marketplaceVendorIds(order) {
    const ids = Array.isArray(order.vendorIds) ? order.vendorIds : [];
    if (order.vendorId) ids.push(order.vendorId);
    return [...new Set(ids.filter(Boolean).map(String))];
}

exports.notifyMarketplaceOrderCreated = onDocumentCreated("marketplaceOrders/{orderId}", async event => {
    const order = event.data?.data();
    if (!order) return null;
    const reference = String(order.orderReference || event.params.orderId);
    const vendors = marketplaceVendorIds(order);
    const itemLines = (Array.isArray(order.items) ? order.items : []).slice(0, 5).map(item =>
        String(item.name || "Marketplace item").slice(0, 80) + " × " +
        Math.max(1, Number(item.quantity || 1)) + " — NGN " +
        Number(item.total || (Number(item.customerPrice || 0) * Number(item.quantity || 1))).toLocaleString("en-NG")
    );
    const remainingItems = Math.max(0, (Array.isArray(order.items) ? order.items.length : 0) - itemLines.length);
    const manifest = itemLines.length ? itemLines.join("; ") + (remainingItems ? "; +" + remainingItems + " more item(s)" : "") : "Item details are available in your Vendor Console.";
    const deliverySummary = order.deliveryFeeIncluded === true
        ? "Delivery fee: NGN " + Number(order.deliveryFee || 0).toLocaleString("en-NG")
        : "Delivery fee: awaiting delivery quotation";
    const vendorMessage = [
        "Order " + reference + " received.",
        manifest,
        "Items subtotal: NGN " + Number(order.subtotal || 0).toLocaleString("en-NG"),
        deliverySummary,
        "Payment: " + String(order.paymentStatus || "UNPAID").replace(/_/g, " "),
        "Open your Vendor Console to review and fulfil the order."
    ].join("\\n");
    await Promise.all([
        ...vendors.map(vendorId => createEventNotification(
            event, vendorId, "MARKETPLACE_ORDER_RECEIVED", "New Marketplace order", vendorMessage,
            "./vendor-orders.html?orderId=" + encodeURIComponent(event.params.orderId)
        )),
        createEventNotification(event, order.customerId, "MARKETPLACE_ORDER_RECEIVED", "Order received",
            "Your Marketplace order " + reference + " has been received. Delivery quotation and payment status will appear in your order details.",
            "./customer-orders.html?orderId=" + encodeURIComponent(event.params.orderId))
    ]);
    return null;
});

exports.notifyMarketplaceOrderUpdated = onDocumentUpdated("marketplaceOrders/{orderId}", async event => {
    const before = event.data?.before.data() || {};
    const after = event.data?.after.data() || {};
    const reference = String(after.orderReference || event.params.orderId);
    const vendors = marketplaceVendorIds(after);

    if (before.paymentStatus !== after.paymentStatus && isSuccessfulPaymentStatus(after.paymentStatus)) {
        await Promise.all([
            createEventNotification(event, after.customerId, "MARKETPLACE_PAYMENT_CONFIRMED", "Marketplace payment confirmed",
                "Payment for order " + reference + " has been verified."),
            notifyMany(event, vendors, "MARKETPLACE_PAYMENT_CONFIRMED", "Order payment confirmed",
                "Payment for order " + reference + " has been verified. Continue fulfilment.")
        ]);
        return null;
    }

    const status = String(after.orderStatus || after.status || "").toUpperCase();
    const previousStatus = String(before.orderStatus || before.status || "").toUpperCase();
    if (status === previousStatus) return null;

    const messages = {
        "CONFIRMED": ["Order confirmed", "The vendor has confirmed order " + reference + "."],
        "VENDOR_UNAVAILABLE": ["Order update", "A vendor cannot fulfil part of order " + reference + ". Please check the order status."],
        "PENDING_PAYMENT": ["Delivery quote ready", "The delivery quote for order " + reference + " has been accepted. Complete payment to continue."],
        "CANCELLED": ["Order cancelled", "Order " + reference + " has been cancelled."],
        "REFUNDED": ["Order refunded", "A refund has been recorded for order " + reference + "."]
    };
    const notice = messages[status];
    if (notice) {
        await createEventNotification(event, after.customerId, "MARKETPLACE_ORDER_" + status, notice[0], notice[1]);
    }
    return null;
});

exports.notifyMarketplaceVendorFulfilmentUpdated = onDocumentUpdated(
    "marketplaceOrders/{orderId}/vendorFulfilments/{vendorId}",
    async event => {
        const before = event.data?.before.data() || {};
        const after = event.data?.after.data() || {};
        const status = String(after.status || "").toUpperCase();
        if (status === String(before.status || "").toUpperCase()) return null;
        if (!["READY", "UNAVAILABLE"].includes(status)) return null;

        const orderSnapshot = await db.collection("marketplaceOrders").doc(event.params.orderId).get();
        if (!orderSnapshot.exists) return null;
        const order = orderSnapshot.data() || {};
        const reference = String(order.orderReference || event.params.orderId);
        const ready = status === "READY";
        await createEventNotification(
            event,
            order.customerId,
            "VENDOR_FULFILMENT_" + status,
            ready ? "Vendor confirmed your items" : "Vendor item unavailable",
            ready
                ? "A vendor has confirmed fulfilment for order " + reference + "."
                : "A vendor marked an item unavailable for order " + reference + ". Check your order for updates."
        );
        return null;
    }
);

exports.notifyMarketplaceDeliveryJobUpdated = onDocumentUpdated("marketplaceDeliveryJobs/{jobId}", async event => {
    const before = event.data?.before.data() || {};
    const after = event.data?.after.data() || {};
    const reference = String(after.orderReference || after.orderId || event.params.jobId);
    const recipients = [after.customerId, after.assignedPartnerId, ...(Array.isArray(after.vendorIds) ? after.vendorIds : [])];

    if (before.assignedPartnerId !== after.assignedPartnerId && after.assignedPartnerId) {
        await Promise.all([
            createEventNotification(event, after.assignedPartnerId, "MARKETPLACE_DELIVERY_ASSIGNED", "New delivery assigned",
                "You have been assigned Marketplace delivery " + reference + "."),
            createEventNotification(event, after.customerId, "MARKETPLACE_PARTNER_ASSIGNED", "Delivery partner assigned",
                "A delivery partner has been assigned to order " + reference + ".")
        ]);
    }

    const status = String(after.status || "").toUpperCase();
    const previousStatus = String(before.status || "").toUpperCase();
    if (status !== previousStatus && status === "IN_TRANSIT") {
        await createEventNotification(event, after.customerId, "MARKETPLACE_DELIVERY_IN_TRANSIT", "Your order is on the way",
            "Marketplace order " + reference + " is now in transit.");
    }
    if (status !== previousStatus && ["COMPLETED", "DELIVERED"].includes(status)) {
        await notifyMany(event, recipients, "MARKETPLACE_DELIVERY_COMPLETED", "Marketplace delivery completed",
            "Marketplace delivery " + reference + " has been completed.");
    }
    return null;
});

exports.notifyWalletFundingCompleted = onDocumentUpdated("walletFundings/{fundingId}", async event => {
    const before = event.data?.before.data() || {};
    const after = event.data?.after.data() || {};
    if (String(before.status || "").toUpperCase() === "COMPLETED" ||
        String(after.status || "").toUpperCase() !== "COMPLETED") return null;
    const amount = Number(after.amount || 0);
    await createEventNotification(
        event,
        after.userId,
        "WALLET_FUNDING_COMPLETED",
        "Wallet funding successful",
        "Your wallet has been credited with NGN " + amount.toFixed(2) + "."
    );
    return null;
});

exports.notifyDeliveryUpdated = onDocumentUpdated("deliveries/{deliveryId}", async event => {
    const before = event.data?.before.data() || {};
    const after = event.data?.after.data() || {};
    const reference = String(after.bookingReference || event.params.deliveryId);
    const customerId = after.customerId || after.userId;
    const partnerId = after.partnerId;

    if (before.partnerId !== partnerId && partnerId) {
        await Promise.all([
            createEventNotification(event, partnerId, "DELIVERY_ASSIGNED", "New delivery assigned",
                "Delivery " + reference + " has been assigned to you."),
            createEventNotification(event, customerId, "DELIVERY_PARTNER_ASSIGNED", "Delivery partner assigned",
                "A delivery partner has accepted delivery " + reference + ".")
        ]);
    }

    const status = String(after.status || "").toUpperCase();
    const previousStatus = String(before.status || "").toUpperCase();
    if (status !== previousStatus) {
        const messages = {
            "PICKED_UP": ["Package picked up", "Your package for delivery " + reference + " has been picked up."],
            "IN_TRANSIT": ["Package in transit", "Your package for delivery " + reference + " is on its way."],
            "DELIVERED": ["Delivery completed", "Delivery " + reference + " has been completed."]
        };
        const notice = messages[status];
        if (notice) {
            await Promise.all([
                createEventNotification(event, customerId, "DELIVERY_" + status, notice[0], notice[1]),
                status === "DELIVERED" ? createEventNotification(event, partnerId, "DELIVERY_COMPLETED", notice[0], notice[1]) : Promise.resolve()
            ]);
        }
    }
    return null;
});

exports.notifyRideBookingUpdated = onDocumentUpdated("rideBookings/{rideId}", async event => {
    const before = event.data?.before.data() || {};
    const after = event.data?.after.data() || {};
    const reference = String(after.bookingReference || event.params.rideId);
    const userId = after.userId || after.customerId;
    const driverId = after.driverId;

    if (before.paymentStatus !== after.paymentStatus && isSuccessfulPaymentStatus(after.paymentStatus)) {
        await Promise.all([
            createEventNotification(event, userId, "RIDE_PAYMENT_CONFIRMED", "Ride payment confirmed",
                "Payment for ride booking " + reference + " has been verified."),
            createEventNotification(event, driverId, "RIDE_PAYMENT_CONFIRMED", "Ride payment confirmed",
                "Payment for ride booking " + reference + " has been verified.")
        ]);
        return null;
    }

    const status = String(after.status || "").toUpperCase();
    const previousStatus = String(before.status || "").toUpperCase();
    if (status !== previousStatus && ["CONFIRMED", "COMPLETED", "CANCELLED"].includes(status)) {
        const messages = {
            "CONFIRMED": ["Ride confirmed", "Your ride booking " + reference + " has been confirmed."],
            "COMPLETED": ["Ride completed", "Ride booking " + reference + " has been completed."],
            "CANCELLED": ["Ride cancelled", "Ride booking " + reference + " has been cancelled."]
        };
        const notice = messages[status];
        await createEventNotification(event, userId, "RIDE_" + status, notice[0], notice[1]);
    }
    return null;
});

exports.notifyReferralCreated = onDocumentCreated("referrals/{referralId}", async event => {
    const referral = event.data?.data();
    if (!referral || !referral.referrerUserId) return null;
    await createEventNotification(
        event,
        referral.referrerUserId,
        "AMBASSADOR_REFERRAL_JOINED",
        "New referral joined",
        "Someone joined Dreypella using your referral link."
    );
    return null;
});

exports.notifyAdminOfVendorPayoutRequest = onDocumentCreated("vendorPayoutRequests/{requestId}", async event => {
    const payout = event.data?.data();
    if (!payout || String(payout.status || "").toUpperCase() !== "PENDING") return null;
    const admins = await db.collection("users")
        .where("role", "in", ["ADMIN", "SUPER_ADMIN"])
        .get();
    await notifyMany(
        event,
        admins.docs.map(doc => doc.id),
        "VENDOR_PAYOUT_REQUESTED",
        "Vendor payout request",
        String(payout.vendorName || "A vendor") + " requested a bank payout of NGN " + Number(payout.amount || 0).toFixed(2) + ". Review the vendor settlement queue."
    );
    return null;
});
