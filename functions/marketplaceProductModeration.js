"use strict";

const admin = require("./firebase-admin-compat");
const { FieldValue } = require("firebase-admin/firestore");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { classifyMarketplaceProduct } = require("./marketplaceModerationRules");

const db = admin.firestore();

exports.moderateMarketplaceProduct = onDocumentWritten("products/{productId}", async event => {
    const before = event.data?.before;
    const after = event.data?.after;
    if (!after?.exists) return null;

    const afterData = after.data() || {};
    if (before?.exists) {
        const beforeData = before.data() || {};
        const listingFields = ["name", "productName", "category", "description", "vendorPrice", "price", "stockQuantity", "stock", "imageUrl", "image", "variants", "vendorId"];
        const listingChanged = listingFields.some(field => JSON.stringify(beforeData[field]) !== JSON.stringify(afterData[field]));
        if (!listingChanged && String(beforeData.status || "") === String(afterData.status || "")) return null;
    }

    const productId = event.params.productId;
    const productRef = db.collection("products").doc(productId);
    const eventId = String(event.id || productId).replace(/[^A-Za-z0-9_-]/g, "_");
    const auditRef = db.collection("adminAuditLogs").doc("product_moderation_" + eventId);

    try {
        return await db.runTransaction(async transaction => {
            const [productSnapshot, auditSnapshot] = await Promise.all([
                transaction.get(productRef),
                transaction.get(auditRef)
            ]);
            if (!productSnapshot.exists || auditSnapshot.exists) return null;

            const product = productSnapshot.data() || {};
            if (String(product.status || "").toUpperCase() !== "PENDING_REVIEW") return null;

            const classification = classifyMarketplaceProduct(product);
            const vendorId = String(product.vendorId || "");
            const vendorRef = vendorId ? db.collection("vendors").doc(vendorId) : null;
            const vendorSnapshot = vendorRef ? await transaction.get(vendorRef) : null;
            const vendor = vendorSnapshot?.exists ? vendorSnapshot.data() || {} : {};
            const pickup = vendor.pickupLocation || {};
            const vendorReady = vendorSnapshot?.exists
                && String(vendor.status || "").toUpperCase() === "APPROVED"
                && vendor.pickupLocationStatus === "VERIFIED"
                && Boolean(String(pickup.addressLine || "").trim())
                && Number.isFinite(Number(pickup.latitude))
                && Number.isFinite(Number(pickup.longitude));

            let status = "PENDING_REVIEW";
            let moderationDecision = "HUMAN_REVIEW";
            let reasons = classification.reasons.slice();

            if (classification.decision === "REJECT") {
                status = "REJECTED";
                moderationDecision = "AUTO_REJECTED";
            } else if (classification.decision === "AUTO_APPROVE" && vendorReady) {
                status = "APPROVED";
                moderationDecision = "AUTO_APPROVED";
            } else if (!vendorReady) {
                reasons.push("Vendor approval and verified pickup location are required before publication.");
            }

            const now = FieldValue.serverTimestamp();
            const update = {
                status,
                moderationDecision,
                moderationRisk: classification.risk,
                moderationReasons: reasons,
                moderationPolicyVersion: classification.policyVersion,
                moderationReviewedAt: now,
                moderationEventId: eventId,
                updatedAt: now
            };

            if (moderationDecision === "AUTO_APPROVED") {
                const vendorPrice = Number(product.vendorPrice ?? product.price);
                const platformFee = Math.round((vendorPrice * 0.05 + Number.EPSILON) * 100) / 100;
                update.platformFeeRate = 5;
                update.platformFeePercent = 5;
                update.platformFee = platformFee;
                update.customerPrice = Math.round((vendorPrice + platformFee + Number.EPSILON) * 100) / 100;
                update.approvedBy = "SYSTEM_MARKETPLACE_MODERATION";
                update.approvedAt = now;
            } else if (moderationDecision === "AUTO_REJECTED") {
                update.rejectionReason = reasons.join(" ");
                update.rejectedBy = "SYSTEM_MARKETPLACE_MODERATION";
                update.rejectedAt = now;
            }

            transaction.update(productRef, update);
            transaction.create(auditRef, {
                entityType: "MARKETPLACE_PRODUCT",
                entityId: productId,
                action: moderationDecision,
                actorType: "SYSTEM",
                actorId: "SYSTEM_MARKETPLACE_MODERATION",
                vendorId,
                previousStatus: "PENDING_REVIEW",
                resultingStatus: status,
                risk: classification.risk,
                reasons,
                policyVersion: classification.policyVersion,
                eventId,
                createdAt: now
            });
            return { productId, status, moderationDecision };
        });
    } catch (error) {
        console.error("Marketplace product moderation failed:", { productId, message: error.message });
        throw error;
    }
});
