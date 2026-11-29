const admin = require("firebase-admin");
const crypto = require("crypto");
const { distanceKm } = require("./marketplaceRouting");

const {

    db,

    money,

    generateTransactionReference,

    generateIdempotencyKey,

    assertPositiveAmount

} = require("./walletHelpers");



/*
    PAY WITH WALLET

    Supported:

    RIDE
    DELIVERY
    MARKETPLACE
*/


async function payWithWallet(data, context) {
    if (!context.auth) {
        throw new Error("You must be logged in.");
    }

    const uid = context.auth.uid;

    const paymentType = String(data.paymentType || "").toUpperCase();
    const amount = assertPositiveAmount(data.amount);
    const reference = String(data.reference || "").trim();
    const orderId = String(data.orderId || "").trim();
    const item = String(data.item || "").trim();

    const allowedTypes = ["RIDE", "DELIVERY", "MARKETPLACE"];

    if (!allowedTypes.includes(paymentType)) {
        throw new Error("Invalid payment type.");
    }

    if (!reference) {
        throw new Error("Payment reference is required.");
    }

    if (!orderId) {
        throw new Error("Order or booking ID is required.");
    }

    let collectionName;

    if (paymentType === "RIDE") {
        collectionName = "rideBookings";
    } else if (paymentType === "DELIVERY") {
        collectionName = "deliveries";
    } else {
        collectionName = "marketplaceOrders";
    }

    const idempotencyKey = generateIdempotencyKey(uid, reference);
    const transactionRef = db.collection("walletTransactions").doc(idempotencyKey);
    const walletRef = db.collection("wallets").doc(uid);
    const recordRef = db.collection(collectionName).doc(orderId);

    const result = await db.runTransaction(async transaction => {
        const existing = await transaction.get(transactionRef);

        if (existing.exists) {
            const prior = existing.data() || {};
            if (
                prior.userId !== uid ||
                prior.orderId !== orderId ||
                String(prior.paymentType || "").toUpperCase() !== paymentType ||
                money(prior.amount || 0) !== amount
            ) {
                throw new Error("This payment reference has already been used for a different transaction. Refresh your order and try again.");
            }
            return {
                alreadyProcessed: true,
                data: prior
            };
        }

        /*
            IMPORTANT:
            Read and validate the business record BEFORE touching
            the customer's wallet.
        */
        const recordSnapshot = await transaction.get(recordRef);

        if (!recordSnapshot.exists) {
            throw new Error(
                `Payment record not found: ${collectionName}/${orderId}`
            );
        }

        const record = recordSnapshot.data();

        const ownerId =
            record.userId ||
            record.customerId ||
            null;

        if (!ownerId || ownerId !== uid) {
            throw new Error("You cannot pay for this record.");
        }

        if (
            record.paymentStatus === "PAID" ||
            record.paymentStatus === "SUCCESS"
        ) {
            throw new Error("This record has already been paid.");
        }

        /*
            Make sure the amount being charged matches
            the authoritative price stored by the application.
        */
        let expectedAmount = 0;
        let priceLabel = "payment";
        let marketplaceDeliveryJob = null;
        let marketplacePartnerLocationRef = null;
        let marketplacePartnerLocationUpdate = null;

        if (paymentType === "RIDE") {
            expectedAmount = money(record.totalFare || 0);
            priceLabel = "ride fare";
        }
        else if (paymentType === "DELIVERY") {
            expectedAmount = money(record.customerPrice || 0);
            priceLabel = "delivery price";
        }
        else if (paymentType === "MARKETPLACE") {
            if (
                record.deliveryQuoteStatus !== "ACCEPTED" ||
                record.orderStatus !== "AWAITING_PAYMENT"
            ) {
                throw new Error(
                    "This Marketplace order is not ready for payment. Review and accept the final delivery quote first."
                );
            }
            const quoteExpiry = record.deliveryQuote?.expiresAt;
            if (!quoteExpiry || typeof quoteExpiry.toMillis !== "function" || quoteExpiry.toMillis() <= Date.now()) {
                throw new Error("The accepted delivery quote has expired. Contact Dreypella for a refreshed quote.");
            }
            expectedAmount = money(record.total || 0);
            priceLabel = "marketplace order total";

            const vendorIds = Array.isArray(record.vendorIds)
                ? Array.from(new Set(record.vendorIds.map(value => String(value || "").trim()).filter(Boolean)))
                : [];
            if (!vendorIds.length || vendorIds.length > 10) {
                throw new Error("Marketplace vendor information is invalid. Contact Dreypella before paying.");
            }
            const vendorRefs = vendorIds.map(vendorId => db.collection("vendors").doc(vendorId));
            const vendorSnapshots = await Promise.all(vendorRefs.map(ref => transaction.get(ref)));
            for (const vendorSnapshot of vendorSnapshots) {
                const vendor = vendorSnapshot.exists ? vendorSnapshot.data() || {} : {};
                const pickup = vendor.pickupLocation || {};
                if (
                    !vendorSnapshot.exists ||
                    String(vendor.status || "").toUpperCase() !== "APPROVED" ||
                    vendor.pickupLocationStatus !== "VERIFIED" ||
                    !pickup.addressLine ||
                    !Number.isFinite(Number(pickup.latitude)) ||
                    !Number.isFinite(Number(pickup.longitude))
                ) {
                    throw new Error("A vendor pickup location is missing or invalid. Contact Dreypella before paying.");
                }
            }

            const deliveryJobRef = db.collection("marketplaceDeliveryJobs").doc(orderId);
            const deliveryJobSecretRef = db.collection("marketplaceDeliveryJobSecrets").doc(orderId);
            const [deliveryJobSnapshot, deliveryJobSecretSnapshot] = await Promise.all([
                transaction.get(deliveryJobRef),
                transaction.get(deliveryJobSecretRef)
            ]);
            if (deliveryJobSnapshot.exists || deliveryJobSecretSnapshot.exists) {
                throw new Error("A delivery job already exists for this order. Contact Dreypella before retrying payment.");
            }

            const quote = record.deliveryQuote || {};
            const isDirect = String(quote.fulfilmentMethod || "").toUpperCase() === "DIRECT";
            const isHub = String(quote.fulfilmentMethod || "").toUpperCase() === "HUB";
            let directAssignment = null;
            if (isHub) {
                const hubId = String(quote.hub?.hubId || "");
                const firstMile = quote.firstMilePlan || {};
                if (!hubId || !Number.isFinite(Number(firstMile.cost)) || Number(firstMile.cost) <= 0 || !firstMile.responsibility || !firstMile.payer || !firstMile.notes) {
                    throw new Error("The approved hub or documented first-mile cost plan is missing. Request a refreshed quote.");
                }
                const hubSnapshot = await transaction.get(db.collection("marketplaceHubs").doc(hubId));
                const hub = hubSnapshot.exists ? hubSnapshot.data() || {} : {};
                const totalWeightKg = (record.items || []).reduce((sum, item) => sum + Number(item.packageWeightKg || 0) * Number(item.quantity || 0), 0);
                const totalVolumeCm3 = (record.items || []).reduce((sum, item) => sum + Number(item.packageLengthCm || 0) * Number(item.packageWidthCm || 0) * Number(item.packageHeightCm || 0) * Number(item.quantity || 0), 0);
                const quotedHub = quote.hub || {};
                const hubChanged = String(hub.name || "") !== String(quotedHub.name || "") ||
                    String(hub.addressLine || "") !== String(quotedHub.addressLine || "") ||
                    Number(hub.latitude) !== Number(quotedHub.latitude) ||
                    Number(hub.longitude) !== Number(quotedHub.longitude);
                if (!hubSnapshot.exists || String(hub.status || "").toUpperCase() !== "APPROVED" || hubChanged || !Number.isFinite(totalWeightKg) || totalWeightKg <= 0 || !Number.isFinite(totalVolumeCm3) || totalVolumeCm3 <= 0 || totalWeightKg > Number(hub.maxWeightKg) || totalVolumeCm3 > Number(hub.maxVolumeCm3)) {
                    throw new Error("The selected hub is no longer approved, has changed location or cannot handle this order. Request a refreshed quote.");
                }
            }
            if (isDirect) {
                const partnerId = String(quote.partnerId || "").trim();
                const routePlan = quote.routePlan || {};
                const routeVendorIds = Array.isArray(routePlan.orderedVendorIds) ? routePlan.orderedVendorIds.map(id => String(id)) : [];
                if (!partnerId || !routePlan.origin || !routePlan.originCapturedAt || routeVendorIds.length !== vendorIds.length || new Set(routeVendorIds).size !== vendorIds.length || routeVendorIds.some(id => !vendorIds.includes(id))) {
                    throw new Error("The direct delivery quote is missing its assigned partner or contains an invalid pickup route. Request a refreshed quote.");
                }
                const partnerRef = db.collection("users").doc(partnerId);
                const locationRef = db.collection("partnerLocations").doc(partnerId);
                const [partnerSnapshot, locationSnapshot] = await Promise.all([
                    transaction.get(partnerRef),
                    transaction.get(locationRef)
                ]);
                const partner = partnerSnapshot.exists ? partnerSnapshot.data() || {} : {};
                const location = locationSnapshot.exists ? locationSnapshot.data() || {} : {};
                const originTime = routePlan.originCapturedAt;
                const locationTime = location.lastUpdated;
                const role = String(partner.role || "").toUpperCase();
                if (!partnerSnapshot.exists || !locationSnapshot.exists || !["WALKER", "RIDER", "DRIVER"].includes(role) || role !== String(quote.partnerRole || "").toUpperCase() || partner.suspended === true || partner.disabled === true || (partner.accountStatus && String(partner.accountStatus).toUpperCase() !== "ACTIVE")) {
                    throw new Error("The selected direct delivery partner is no longer eligible. Request a new quote.");
                }
                const locationAge = locationTime && typeof locationTime.toMillis === "function" ? Date.now() - locationTime.toMillis() : Infinity;
                const movementKm = Number.isFinite(Number(location.lat ?? location.latitude)) && Number.isFinite(Number(location.lon ?? location.longitude))
                    ? distanceKm({ latitude: Number(location.lat ?? location.latitude), longitude: Number(location.lon ?? location.longitude) }, routePlan.origin)
                    : Infinity;
                if (location.online !== true || location.available !== true || !originTime || typeof originTime.toMillis !== "function" || !locationTime || typeof locationTime.toMillis !== "function" || locationAge < -10000 || locationAge > 60000 || movementKm > 0.25) {
                    throw new Error("The selected partner moved or is no longer available. Contact Dreypella for a refreshed delivery quote.");
                }
                const vendorById = new Map(vendorIds.map((id, index) => [id, vendorSnapshots[index].data() || {}]));
                const pickups = routePlan.orderedVendorIds.map(id => {
                    const vendor = vendorById.get(String(id));
                    if (!vendor) throw new Error("The direct route contains an unknown vendor pickup.");
                    const pickup = vendor.pickupLocation || {};
                    if (vendor.pickupLocationStatus !== "VERIFIED" || !pickup.addressLine || !Number.isFinite(Number(pickup.latitude)) || !Number.isFinite(Number(pickup.longitude))) {
                        throw new Error("A vendor pickup profile changed after the quote was issued.");
                    }
                    return {
                        vendorId: String(id),
                        vendorName: String(vendor.businessName || vendor.storeName || vendor.name || "Marketplace Vendor"),
                        addressLine: pickup.addressLine,
                        landmark: pickup.landmark || "",
                        city: pickup.city || "",
                        state: pickup.state || "",
                        country: pickup.country || "Nigeria",
                        latitude: Number(pickup.latitude),
                        longitude: Number(pickup.longitude),
                        contactName: pickup.contactName || "",
                        contactPhone: pickup.contactPhone || "",
                        instructions: pickup.instructions || ""
                    };
                });
                directAssignment = { partnerId, partner, locationRef, location, pickups, routePlan };
                marketplacePartnerLocationRef = locationRef;
                marketplacePartnerLocationUpdate = {
                    available: false,
                    assignedJobId: orderId,
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                };
            }

            const deliveryOtp = String(crypto.randomInt(100000, 1000000));
            const deliveryOtpHash = crypto.createHash("sha256").update(deliveryOtp).digest("hex");
            marketplaceDeliveryJob = {
                ref: deliveryJobRef,
                secretRef: deliveryJobSecretRef,
                secretData: { deliveryOtpHash, deliveryOtp, attempts: 0, createdAt: admin.firestore.FieldValue.serverTimestamp() },
                data: {
                    orderId,
                    orderReference: record.orderReference || reference,
                    customerId: uid,
                    customerName: record.customerName || "Customer",
                    customerPhone: record.customerPhone || "",
                    vendorIds,
                    vendorCount: vendorIds.length,
                    destination: record.deliveryAddress || {},
                    fulfilmentMethod: quote.fulfilmentMethod || "MANUAL",
                    deliveryNotes: quote.notes || "",
                    deliveryFee: money(record.deliveryFee || 0),
                    status: directAssignment
                        ? "PARTNER_ASSIGNED"
                        : String(quote.fulfilmentMethod || "").toUpperCase() === "HUB"
                            ? "AWAITING_HUB_INTAKE"
                            : "AWAITING_PARTNER_ASSIGNMENT",
                    hub: quote.hub || null,
                    firstMilePlan: quote.firstMilePlan || null,
                    hubIntakeStatus: String(quote.fulfilmentMethod || "").toUpperCase() === "HUB" ? "PENDING" : null,
                    assignedPartnerId: directAssignment?.partnerId || null,
                    assignedPartnerName: directAssignment ? String(directAssignment.partner.name || directAssignment.partner.displayName || "Delivery Partner") : null,
                    assignedPartnerRole: directAssignment ? String(directAssignment.partner.role || "").toUpperCase() : null,
                    assignedPartnerLocation: directAssignment ? { latitude: Number(directAssignment.location.lat ?? directAssignment.location.latitude), longitude: Number(directAssignment.location.lon ?? directAssignment.location.longitude), capturedAt: directAssignment.location.lastUpdated } : null,
                    pickups: directAssignment ? directAssignment.pickups : [],
                    routePlan: directAssignment ? directAssignment.routePlan : null,
                    routePlanStatus: directAssignment ? "OPTIMIZED" : "PENDING",
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                }
            };
        }

        if (expectedAmount <= 0) {
            throw new Error(
                `The ${priceLabel} is invalid.`
            );
        }

        if (money(amount) !== expectedAmount) {
            throw new Error(
                `Payment amount does not match the ${priceLabel}.`
            );
        }

        const walletSnapshot = await transaction.get(walletRef);

        if (!walletSnapshot.exists) {
            throw new Error("Wallet does not exist.");
        }

        const wallet = walletSnapshot.data();
        const balance = money(wallet.availableBalance || 0);

        if (balance < amount) {
            const shortfall =
                money(amount - balance);

            const error =
                new Error(
                    "Insufficient wallet balance."
                );

            error.code =
                "INSUFFICIENT_WALLET_BALANCE";

            error.shortfall =
                shortfall;

            error.walletBalance =
                balance;

            error.requiredAmount =
                amount;

            throw error;
        }

        /*
            RIDE SEAT HOLD CONVERSION
            -------------------------
            Wallet payment must convert the temporary seat holds
            into permanent booked seats inside this SAME transaction
            as the wallet debit and booking payment update.

            Delivery and marketplace payments do not use ride seats.
        */
        let rideSeatHoldRefs = [];

        if (paymentType === "RIDE") {
            const isPayOnDepartureReservation =
                record.status ===
                "RESERVED" &&
                record.paymentMethod ===
                "PAY_ON_DEPARTURE";

            if (
                record.status !==
                "PENDING_PAYMENT" &&
                !isPayOnDepartureReservation
            ) {
                throw new Error(
                    "This ride booking is no longer awaiting payment."
                );
            }

            const tripId =
                String(
                    record.tripId ||
                    ""
                ).trim();

            const groupId =
                String(
                    record.groupId ||
                    ""
                ).trim();

            const assignedSeatNumbers =
                Array.isArray(
                    record.assignedSeatNumbers
                )
                    ? record.assignedSeatNumbers
                        .map(
                            seat =>
                                Number(seat)
                        )
                        .filter(
                            Number.isInteger
                        )
                    : [];

            const requestedSeats =
                Number(
                    record.seats
                );

            if (
                !tripId ||
                !groupId ||
                !Number.isInteger(
                    requestedSeats
                ) ||
                requestedSeats < 1 ||
                requestedSeats > 8 ||
                assignedSeatNumbers.length !==
                    requestedSeats ||
                new Set(
                    assignedSeatNumbers
                ).size !==
                    assignedSeatNumbers.length
            ) {
                throw new Error(
                    "Ride booking seat information is invalid."
                );
            }

            const tripRef =
                db
                    .collection("trips")
                    .doc(tripId);

            const tripSnapshot =
                await transaction.get(
                    tripRef
                );

            if (!tripSnapshot.exists) {
                throw new Error(
                    "Ride trip not found."
                );
            }

            const trip =
                tripSnapshot.data();

            if (
                isPayOnDepartureReservation
            ) {
                if (
                    trip.status !==
                    "AVAILABLE"
                ) {
                    throw new Error(
                        "This Pay on Departure reservation can no longer be paid because the trip has started."
                    );
                }

                const departureDate =
                    trip.departureTime &&
                    typeof trip.departureTime.toDate ===
                        "function"
                        ? trip.departureTime.toDate()
                        : new Date(
                            trip.departureTime ||
                            ""
                        );

                if (
                    !Number.isFinite(
                        departureDate.getTime()
                    ) ||
                    departureDate.getTime() <=
                        Date.now()
                ) {
                    throw new Error(
                        "This Pay on Departure reservation can no longer be paid because the trip has reached its departure time."
                    );
                }
            }

            if (
                !Array.isArray(
                    trip.groups
                )
            ) {
                throw new Error(
                    "Ride trip group information is invalid."
                );
            }

            const groupIndex =
                trip.groups.findIndex(
                    group =>
                        String(
                            group?.groupId ||
                            ""
                        ).trim() ===
                        groupId
                );

            if (
                groupIndex < 0
            ) {
                throw new Error(
                    "Selected ride group was not found."
                );
            }

            const selectedGroup =
                trip.groups[groupIndex];

            const capacity =
                Number(
                    selectedGroup.capacity
                );

            if (
                !Number.isInteger(
                    capacity
                ) ||
                capacity < 1
            ) {
                throw new Error(
                    "Ride group capacity is invalid."
                );
            }

            const rawBookedSeatNumbers =
                Array.isArray(
                    selectedGroup.bookedSeatNumbers
                )
                    ? selectedGroup.bookedSeatNumbers
                    : [];

            const bookedSeatNumbers =
                rawBookedSeatNumbers.map(
                    seat =>
                        Number(seat)
                );

            if (
                bookedSeatNumbers.some(
                    seat =>
                        !Number.isInteger(seat) ||
                        seat < 1 ||
                        seat > capacity
                )
            ) {
                throw new Error(
                    "Stored booked ride seat data is invalid."
                );
            }

            const bookedSet =
                new Set(
                    bookedSeatNumbers
                );

            if (
                bookedSet.size !==
                bookedSeatNumbers.length
            ) {
                throw new Error(
                    "Stored booked ride seat data contains duplicates."
                );
            }

            for (
                const seatNumber
                of assignedSeatNumbers
            ) {
                if (
                    seatNumber < 1 ||
                    seatNumber > capacity
                ) {
                    throw new Error(
                        "A booked ride seat is outside the group capacity."
                    );
                }

                if (
                    bookedSet.has(
                        seatNumber
                    )
                ) {
                    throw new Error(
                        "One or more selected ride seats are already booked."
                    );
                }
            }

            const holdCollection =
                db.collection(
                    "rideSeatHolds"
                );

            const holdKeyPrefix =
                encodeURIComponent(
                    tripId
                ) +
                "__" +
                encodeURIComponent(
                    groupId
                );

            const now =
                admin.firestore.Timestamp.now();

            for (
                const seatNumber
                of assignedSeatNumbers
            ) {
                const holdRef =
                    holdCollection.doc(
                        holdKeyPrefix +
                        "__" +
                        seatNumber
                    );

                const holdSnapshot =
                    await transaction.get(
                        holdRef
                    );

                if (
                    !holdSnapshot.exists
                ) {
                    throw new Error(
                        "One or more ride seat holds are missing or have expired."
                    );
                }

                const hold =
                    holdSnapshot.data();

                const expiresAt =
                    hold.expiresAt;

                const expectedHoldStatus =
                    isPayOnDepartureReservation
                        ? "RESERVED"
                        : "HELD";

                if (
                    hold.status !==
                    expectedHoldStatus ||
                    String(
                        hold.bookingId ||
                        ""
                    ) !==
                    orderId ||
                    String(
                        hold.userId ||
                        ""
                    ) !==
                    uid ||
                    String(
                        hold.tripId ||
                        ""
                    ) !==
                    tripId ||
                    String(
                        hold.groupId ||
                        ""
                    ) !==
                    groupId ||
                    Number(
                        hold.seatNumber
                    ) !==
                    seatNumber ||
                    !expiresAt ||
                    typeof expiresAt.toMillis !==
                        "function" ||
                    expiresAt.toMillis() <=
                        now.toMillis()
                ) {
                    throw new Error(
                        "One or more ride seat holds are invalid or have expired."
                    );
                }

                rideSeatHoldRefs.push(
                    holdRef
                );
            }

            const updatedBookedSeatNumbers =
                Array.from(
                    new Set([
                        ...bookedSeatNumbers,
                        ...assignedSeatNumbers
                    ])
                ).sort(
                    (a, b) =>
                        a - b
                );

            const updatedGroup = {
                ...selectedGroup,
                bookedSeatNumbers:
                    updatedBookedSeatNumbers,
                availableSeats:
                    capacity -
                    updatedBookedSeatNumbers.length
            };

            const updatedGroups =
                trip.groups.map(
                    (group, index) =>
                        index === groupIndex
                            ? updatedGroup
                            : group
                );

            const tripAvailableSeats =
                updatedGroups.reduce(
                    (total, group) => {
                        const groupCapacity =
                            Number(
                                group.capacity
                            );

                        const groupBooked =
                            Array.isArray(
                                group.bookedSeatNumbers
                            )
                                ? group.bookedSeatNumbers
                                    .map(
                                        seat =>
                                            Number(seat)
                                    )
                                    .filter(
                                        Number.isInteger
                                    ).length
                                : 0;

                        const groupAvailable =
                            groupCapacity -
                            groupBooked;

                        return (
                            total +
                            Math.max(
                                0,
                                groupAvailable
                            )
                        );
                    },
                    0
                );

            transaction.update(
                tripRef,
                {
                    groups:
                        updatedGroups,
                    availableSeats:
                        tripAvailableSeats,
                    updatedAt:
                        admin.firestore.FieldValue.serverTimestamp()
                }
            );

            for (
                const holdRef
                of rideSeatHoldRefs
            ) {
                transaction.delete(
                    holdRef
                );
            }
        }

        const newBalance = money(balance - amount);
        const transactionId = generateTransactionReference("DR-PAY");

        /*
            All transaction reads must be completed before any
            transaction write. The wallet debit, ride seat
            confirmation, and payment record update remain atomic.
        */
        transaction.set(transactionRef, {
            transactionId,
            userId: uid,
            type: "PAYMENT",
            paymentType,
            amount,
            direction: "DEBIT",
            status: "SUCCESS",
            reference,
            orderId,
            bookingId: paymentType === "RIDE" ? orderId : null,
            item,
            description: `${priceLabel} - ${orderId}`,
            balanceBefore: balance,
            balanceAfter: newBalance,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        transaction.update(walletRef, {
            availableBalance: newBalance,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        /*
            Mark the actual business record paid inside the SAME
            Firestore transaction as the wallet debit and, for rides,
            the permanent seat assignment.
        */
        const paymentUpdate = {
            paymentStatus: "PAID",
            paymentMethod: "WALLET",
            paidAmount: amount,
            paymentReference: reference,
            walletTransactionId: transactionId,
            paidAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        };

        if (paymentType === "RIDE") {
            paymentUpdate.status = "CONFIRMED";
        }
        else if (paymentType === "DELIVERY") {
            paymentUpdate.status = "PAYMENT_CONFIRMED";
        }
        else {
            paymentUpdate.orderStatus = "CONFIRMED";
            paymentUpdate.status = "CONFIRMED";
            paymentUpdate.fulfilmentStatus = marketplaceDeliveryJob?.data?.status === "AWAITING_HUB_INTAKE" ? "AWAITING_HUB_INTAKE" : "AWAITING_DISPATCH";
            paymentUpdate.deliveryStatus = marketplaceDeliveryJob?.data?.status || "AWAITING_PARTNER_ASSIGNMENT";
            if (marketplaceDeliveryJob?.data?.assignedPartnerId) {
                paymentUpdate.deliveryPartnerId = marketplaceDeliveryJob.data.assignedPartnerId;
                paymentUpdate.deliveryPartnerName = marketplaceDeliveryJob.data.assignedPartnerName;
            }
            if (marketplaceDeliveryJob?.data?.fulfilmentMethod === "HUB") {
                paymentUpdate.hubIntakeStatus = "PENDING";
            }
        }

        transaction.update(recordRef, paymentUpdate);

        if (marketplaceDeliveryJob) {
            transaction.create(marketplaceDeliveryJob.ref, marketplaceDeliveryJob.data);
            transaction.create(marketplaceDeliveryJob.secretRef, marketplaceDeliveryJob.secretData);
            if (marketplacePartnerLocationRef && marketplacePartnerLocationUpdate) {
                transaction.update(marketplacePartnerLocationRef, marketplacePartnerLocationUpdate);
            }
        }

        return {
            alreadyProcessed: false,
            transactionId,
            newBalance
        };
    });

    return {
        success: true,
        transactionId:
            result.transactionId ||
            result.data?.transactionId,
        amount,
        status: "SUCCESS"
    };
}

module.exports = {

    payWithWallet

};