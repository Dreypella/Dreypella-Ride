"use strict";

const admin = require("./firebase-admin-compat");
const { onSchedule } = require("firebase-functions/v2/scheduler");

const db = admin.firestore();
const HOUR_MS = 60 * 60 * 1000;

exports.expireStaleMarketplaceOrders = onSchedule("every 30 minutes", async () => {
    const now = Date.now();
    const cutoff = admin.firestore.Timestamp.fromMillis(now - 24 * HOUR_MS);
    const staleOrders = await db.collection("marketplaceOrders")
        .where("paymentStatus", "in", ["NOT_DUE", "UNPAID"])
        .where("createdAt", "<", cutoff)
        .orderBy("createdAt", "asc")
        .limit(100)
        .get();

    let expiredCount = 0;
    for (const candidate of staleOrders.docs) {
        const orderRef = candidate.ref;
        const expired = await db.runTransaction(async transaction => {
            const orderSnapshot = await transaction.get(orderRef);
            if (!orderSnapshot.exists) return false;
            const order = orderSnapshot.data() || {};
            if (order.paymentStatus === "PAID" || ["CANCELLED", "COMPLETED", "VENDOR_UNAVAILABLE", "REFUNDED"].includes(String(order.orderStatus || "").toUpperCase())) return false;

            const createdAt = order.createdAt && typeof order.createdAt.toMillis === "function" ? order.createdAt.toMillis() : 0;
            const quoteExpiry = order.deliveryQuote?.expiresAt && typeof order.deliveryQuote.expiresAt.toMillis === "function"
                ? order.deliveryQuote.expiresAt.toMillis()
                : null;
            const quotePending = ["PENDING_CUSTOMER_ACCEPTANCE", "ACCEPTED"].includes(String(order.deliveryQuoteStatus || "").toUpperCase());
            const shouldExpire = quotePending
                ? quoteExpiry !== null && quoteExpiry <= now
                : createdAt > 0 && createdAt <= now - 48 * HOUR_MS;
            if (!shouldExpire) return false;

            const fulfilmentsSnapshot = await transaction.get(orderRef.collection("vendorFulfilments"));
            const items = Array.isArray(order.items) ? order.items : [];
            const shouldRestore = order.stockReserved === true && !order.stockRestoredAt;
            const productRefs = shouldRestore ? items.map(item => db.collection("products").doc(String(item.productId || ""))) : [];
            const productSnapshots = shouldRestore ? await Promise.all(productRefs.map(ref => transaction.get(ref))) : [];
            const timestamp = admin.firestore.FieldValue.serverTimestamp();

            if (shouldRestore) {
                for (let index = 0; index < productSnapshots.length; index += 1) {
                    const snapshot = productSnapshots[index];
                    if (!snapshot.exists) continue;
                    const quantity = Number(items[index]?.quantity || 0);
                    if (!Number.isInteger(quantity) || quantity <= 0) continue;
                    const product = snapshot.data() || {};
                    transaction.update(productRefs[index], {
                        stockQuantity: Number(product.stockQuantity ?? product.stock ?? 0) + quantity,
                        updatedAt: timestamp
                    });
                }
            }

            for (const fulfilment of fulfilmentsSnapshot.docs) {
                if (["DELIVERED", "CANCELLED"].includes(String(fulfilment.data()?.status || "").toUpperCase())) continue;
                transaction.update(fulfilment.ref, {
                    status: "CANCELLED",
                    readiness: "CANCELLED",
                    cancellationReason: "Marketplace order expired before payment.",
                    updatedAt: timestamp
                });
            }
            transaction.update(orderRef, {
                status: "CANCELLED",
                orderStatus: "CANCELLED",
                fulfilmentStatus: "CANCELLED",
                deliveryQuoteStatus: "EXPIRED",
                cancellationReason: "Marketplace order expired before payment.",
                cancelledAt: timestamp,
                stockReserved: shouldRestore ? false : order.stockReserved || false,
                stockRestoredAt: shouldRestore ? timestamp : (order.stockRestoredAt || null),
                updatedAt: timestamp
            });
            return true;
        });
        if (expired) expiredCount += 1;
    }

    console.log("Marketplace order cleanup completed.", {
        examined: staleOrders.size,
        expired: expiredCount
    });
});
