const admin = require("./firebase-admin-compat");

const db = admin.firestore();

const ACTIVE_DELIVERY_STATUSES = [
    "PICKED_UP",
    "IN_TRANSIT"
];

const PARTNER_ROLES = [
    "WALKER",
    "RIDER",
    "DRIVER"
];

const PARTNER_PERCENTAGE = 0.65;

function isOperablePartner(partner) {
    if (!partner) {
        return false;
    }

    if (!PARTNER_ROLES.includes(partner.role)) {
        return false;
    }

    if (
        partner.accountStatus &&
        String(partner.accountStatus).toUpperCase() !== "ACTIVE"
    ) {
        return false;
    }

    if (partner.suspended === true || partner.disabled === true) {
        return false;
    }

    return true;
}

async function verifyDeliveryPickup(data, context) {
    if (!context || !context.auth || !context.auth.uid) {
        throw new Error("You must be logged in to verify pickup.");
    }

    const partnerUid = context.auth.uid;
    const deliveryId = String(data?.deliveryId || "").trim();
    const pickupOtp = String(data?.pickupOtp || "").trim();

    if (!deliveryId || !/^\d{6}$/.test(pickupOtp)) {
        throw new Error("A valid delivery ID and 6-digit pickup code are required.");
    }

    const deliveryRef = db.collection("deliveries").doc(deliveryId);
    const partnerRef = db.collection("users").doc(partnerUid);

    return db.runTransaction(async transaction => {
        const [deliverySnapshot, partnerSnapshot] = await Promise.all([
            transaction.get(deliveryRef),
            transaction.get(partnerRef)
        ]);

        if (!deliverySnapshot.exists) throw new Error("Delivery was not found.");
        if (!partnerSnapshot.exists || !isOperablePartner(partnerSnapshot.data())) {
            throw new Error("Your partner account is not eligible to verify pickups.");
        }

        const delivery = deliverySnapshot.data();
        if (delivery.partnerId !== partnerUid) throw new Error("You are not assigned to this delivery.");
        if (delivery.status !== "PARTNER_ASSIGNED" || delivery.pickupVerified === true) {
            throw new Error("This delivery is not awaiting pickup verification.");
        }
        if (String(delivery.pickupOtp || "") !== pickupOtp) {
            throw new Error("The pickup verification code is incorrect.");
        }

        transaction.update(deliveryRef, {
            status: "PICKED_UP",
            pickupVerified: true,
            pickupVerifiedAt: admin.firestore.FieldValue.serverTimestamp(),
            tracking: { ...(delivery.tracking || {}), active: true },
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return { success: true, deliveryId, status: "PICKED_UP" };
    });
}

async function verifyDeliveryOtp(data, context) {
    if (!context || !context.auth || !context.auth.uid) {
        throw new Error("You must be logged in to verify delivery.");
    }

    const partnerUid = context.auth.uid;
    const deliveryId = String(data?.deliveryId || "").trim();
    const deliveryOtp = String(data?.deliveryOtp || "").trim();

    if (!deliveryId || !/^\d{6}$/.test(deliveryOtp)) {
        throw new Error("A valid delivery ID and 6-digit delivery OTP are required.");
    }

    const deliveryRef = db.collection("deliveries").doc(deliveryId);
    const partnerRef = db.collection("users").doc(partnerUid);

    return db.runTransaction(async transaction => {
        const [deliverySnapshot, partnerSnapshot] = await Promise.all([
            transaction.get(deliveryRef),
            transaction.get(partnerRef)
        ]);

        if (!deliverySnapshot.exists) throw new Error("Delivery was not found.");
        if (!partnerSnapshot.exists || !isOperablePartner(partnerSnapshot.data())) {
            throw new Error("Your partner account is not eligible to verify deliveries.");
        }

        const delivery = deliverySnapshot.data();
        if (delivery.partnerId !== partnerUid) throw new Error("You are not assigned to this delivery.");
        if (!["PICKED_UP", "IN_TRANSIT"].includes(String(delivery.status || "").toUpperCase()) ||
            delivery.pickupVerified !== true) {
            throw new Error("Verify pickup before confirming delivery.");
        }
        if (delivery.deliveryVerified === true) throw new Error("This delivery has already been verified.");
        if (String(delivery.deliveryOtp || "") !== deliveryOtp) {
            throw new Error("The delivery verification code is incorrect.");
        }

        transaction.update(deliveryRef, {
            deliveryVerified: true,
            deliveryVerifiedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return { success: true, deliveryId, verified: true };
    });
}

async function completeDelivery(data, context) {
    if (!context || !context.auth || !context.auth.uid) {
        throw new Error("You must be logged in to complete a delivery.");
    }

    const partnerUid = context.auth.uid;
    const deliveryId = data && data.deliveryId;

    if (
        typeof deliveryId !== "string" ||
        !deliveryId.trim()
    ) {
        throw new Error("A valid delivery ID is required.");
    }

    const deliveryRef = db
        .collection("deliveries")
        .doc(deliveryId);

    const partnerRef = db
        .collection("users")
        .doc(partnerUid);

    const walletRef = db
        .collection("wallets")
        .doc(partnerUid);

    const earningsTransactionRef = db
        .collection("walletTransactions")
        .doc(`PARTNER_EARNINGS-${deliveryId}`);

    return db.runTransaction(async transaction => {
        const [
            deliverySnapshot,
            partnerSnapshot,
            walletSnapshot,
            earningsSnapshot
        ] = await Promise.all([
            transaction.get(deliveryRef),
            transaction.get(partnerRef),
            transaction.get(walletRef),
            transaction.get(earningsTransactionRef)
        ]);

        if (!deliverySnapshot.exists) {
            throw new Error("Delivery was not found.");
        }

        if (!partnerSnapshot.exists) {
            throw new Error("Partner account was not found.");
        }

        const delivery = deliverySnapshot.data();
        const partner = partnerSnapshot.data();

        if (!isOperablePartner(partner)) {
            throw new Error(
                "Your partner account is not currently eligible to complete deliveries."
            );
        }

        if (delivery.partnerId !== partnerUid) {
            throw new Error(
                "You are not assigned to this delivery."
            );
        }

        // Completion may be retried after a network interruption. Return the
        // original result only when both the delivery and its payout record
        // prove that the transaction already completed.
        if (delivery.status === "DELIVERED" && earningsSnapshot.exists) {
            return {
                success: true,
                alreadyCompleted: true,
                deliveryId,
                bookingReference: delivery.bookingReference || null,
                status: "DELIVERED"
            };
        }

        if (!walletSnapshot.exists) {
            throw new Error("Partner wallet does not exist.");
        }

        const wallet = walletSnapshot.data();

        if (
            !ACTIVE_DELIVERY_STATUSES.includes(
                String(delivery.status || "").toUpperCase()
            ) ||
            delivery.pickupVerified !== true
        ) {
            throw new Error(
                "This delivery is not in a completable state."
            );
        }

        // The recipient OTP is checked and persisted by verifyDeliveryOtp.
        // Requiring that server-side verification here prevents a caller from
        // bypassing the verification step by invoking this completion endpoint.
        if (delivery.deliveryVerified !== true) {
            throw new Error(
                "Recipient delivery verification must be completed first."
            );
        }

        const bookingSnapshot = delivery.bookingReference
            ? await transaction.get(
                db.collection("rideBookings")
                    .where("bookingReference", "==", delivery.bookingReference)
                    .limit(1)
              )
            : { empty: true, docs: [] };

        if (delivery.paymentStatus !== "PAID") {
            throw new Error(
                "Delivery payment has not been confirmed."
            );
        }

        const payer =
            String(delivery.payer || "").toUpperCase();

        const paymentMethod =
            String(delivery.paymentMethod || "").toUpperCase();

        const validSenderPayment =
            payer === "SENDER" &&
            delivery.paymentStatus === "PAID" &&
            ["WALLET", "PAYSTACK"].includes(paymentMethod);

        const validReceiverPayment =
            payer === "RECEIVER" &&
            delivery.deliveryType === "LOCAL" &&
            paymentMethod === "PAYSTACK" &&
            delivery.paymentStatus === "PAID";

        if (!validSenderPayment && !validReceiverPayment) {
            throw new Error(
                "Delivery payment confirmation is invalid."
            );
        }

        if (!delivery.paymentReference) {
            throw new Error(
                "Delivery payment could not be verified."
            );
        }

        if (earningsSnapshot.exists) {
            throw new Error(
                "Partner earnings have already been recorded for this delivery."
            );
        }

        const customerPrice = Number(delivery.customerPrice);

        if (
            !Number.isFinite(customerPrice) ||
            customerPrice <= 0
        ) {
            throw new Error(
                "Delivery has an invalid customer price."
            );
        }

        const partnerEarnings =
            Number(
                (customerPrice * PARTNER_PERCENTAGE).toFixed(2)
            );

        if (
            !Number.isFinite(partnerEarnings) ||
            partnerEarnings <= 0
        ) {
            throw new Error(
                "Unable to calculate partner earnings."
            );
        }

        const balanceBefore =
            Number(wallet.availableBalance || 0);

        const balanceAfter =
            balanceBefore + partnerEarnings;

        const lifetimeEarned =
            Number(wallet.lifetimeEarned || 0) +
            partnerEarnings;

        const now =
            admin.firestore.FieldValue.serverTimestamp();

        if (bookingSnapshot && !bookingSnapshot.empty) {
            transaction.update(bookingSnapshot.docs[0].ref, {
                status: "COMPLETED",
                completedAt: now,
                updatedAt: now
            });
        }

        transaction.update(deliveryRef, {
            status: "DELIVERED",
            tracking: {
                ...(delivery.tracking || {}),
                active: false
            },
            deliveredAt: now,
            updatedAt: now
        });

        transaction.update(walletRef, {
            availableBalance: balanceAfter,
            lifetimeEarned,
            updatedAt: now
        });

        transaction.create(
            earningsTransactionRef,
            {
                transactionId:
                    earningsTransactionRef.id,
                userId: partnerUid,
                walletId: partnerUid,
                type: "CREDIT",
                category: "PARTNER_EARNINGS",
                amount: partnerEarnings,
                balanceBefore,
                balanceAfter,
                reference:
                    delivery.bookingReference ||
                    deliveryId,
                description:
                    "Partner earnings for completed delivery.",
                status: "COMPLETED",
                metadata: {
                    deliveryId,
                    bookingReference:
                        delivery.bookingReference || null,
                    customerPrice,
                    partnerPercentage:
                        PARTNER_PERCENTAGE * 100,
                    platformPercentage: 35,
                    paymentReference:
                        delivery.paymentReference
                },
                createdAt: now
            }
        );

        return {
            success: true,
            deliveryId,
            bookingReference:
                delivery.bookingReference || null,
            status: "DELIVERED",
            partnerEarnings,
            walletBalance: balanceAfter
        };
    });
}

module.exports = {
    verifyDeliveryPickup,
    verifyDeliveryOtp,
    completeDelivery
};
