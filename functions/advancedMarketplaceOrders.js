const admin = require("./firebase-admin-compat");
const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { buildDirectRoute, calculateDirectDeliveryPrice, calculateDeliverySettlement, distanceKm } = require("./marketplaceRouting");

const db = admin.firestore();
const PLATFORM_FEE_RATE = 0.05;
const MAX_CART_LINES = 30;
const MAX_QUANTITY_PER_PRODUCT = 50;

function cleanText(value, label, maxLength, required = true) {
    const text = String(value ?? "").trim();
    if (required && !text) {
        throw new HttpsError("invalid-argument", label + " is required.");
    }
    if (text.length > maxLength) {
        throw new HttpsError("invalid-argument", label + " is too long.");
    }
    return text;
}

function money(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function normalizeCartItems(items) {
    if (!Array.isArray(items) || items.length < 1 || items.length > MAX_CART_LINES) {
        throw new HttpsError("invalid-argument", "Your cart must contain between 1 and 30 product lines.");
    }

    const quantities = new Map();
    for (const item of items) {
        const productId = cleanText(item?.productId, "Product ID", 150);
        const quantity = Number(item?.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY_PER_PRODUCT) {
            throw new HttpsError("invalid-argument", "Each product quantity must be a whole number between 1 and 50.");
        }
        quantities.set(productId, (quantities.get(productId) || 0) + quantity);
        if (quantities.get(productId) > MAX_QUANTITY_PER_PRODUCT) {
            throw new HttpsError("invalid-argument", "A product quantity cannot exceed 50.");
        }
    }

    return Array.from(quantities, ([productId, quantity]) => ({ productId, quantity }));
}

function getVendorName(vendor) {
    return String(vendor.businessName || vendor.storeName || vendor.name || "Marketplace Vendor").trim();
}

exports.createMarketplaceOrderRequest = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in before placing an order.");
    }

    const uid = request.auth.uid;
    const data = request.data || {};
    const requestId = cleanText(data.requestId, "Checkout request ID", 100);
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) {
        throw new HttpsError("invalid-argument", "The checkout request ID is invalid. Please refresh and try again.");
    }

    const customerName = cleanText(data.customerName, "Full name", 120);
    const customerPhone = cleanText(data.customerPhone, "Phone number", 30);
    const customerEmail = cleanText(data.customerEmail, "Email address", 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
        throw new HttpsError("invalid-argument", "Enter a valid email address.");
    }

    const address = data.deliveryAddress || {};
    const deliveryAddress = {
        address: cleanText(address.address, "Delivery address", 500),
        city: cleanText(address.city, "Delivery city", 100),
        state: cleanText(address.state, "Delivery state", 100),
        country: cleanText(address.country || "Nigeria", "Delivery country", 100),
        latitude: address.latitude == null || String(address.latitude).trim() === "" ? null : Number(address.latitude),
        longitude: address.longitude == null || String(address.longitude).trim() === "" ? null : Number(address.longitude)
    };
    const hasLatitude = deliveryAddress.latitude !== null;
    const hasLongitude = deliveryAddress.longitude !== null;
    if (hasLatitude !== hasLongitude || (hasLatitude && (!Number.isFinite(deliveryAddress.latitude) || deliveryAddress.latitude < -90 || deliveryAddress.latitude > 90 || !Number.isFinite(deliveryAddress.longitude) || deliveryAddress.longitude < -180 || deliveryAddress.longitude > 180))) {
        throw new HttpsError("invalid-argument", "Delivery destination coordinates are invalid.");
    }
    const customerNote = cleanText(data.customerNote || "", "Order note", 1000, false);

    const cartItems = normalizeCartItems(data.items);
    const productRefs = cartItems.map(item => db.collection("products").doc(item.productId));
    const idempotencyRef = db.collection("marketplaceOrderRequestKeys").doc(uid + "_" + requestId);
    const orderRef = db.collection("marketplaceOrders").doc();
    const orderReference = "DRM-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(3).toString("hex").toUpperCase();

    try {
        return await db.runTransaction(async transaction => {
            const previousRequest = await transaction.get(idempotencyRef);
            if (previousRequest.exists) {
                const previous = previousRequest.data() || {};
                return {
                    success: true,
                    alreadyCreated: true,
                    orderId: previous.orderId,
                    orderReference: previous.orderReference,
                    status: previous.status || "AWAITING_VENDOR_CONFIRMATION"
                };
            }

            const productSnapshots = await Promise.all(
                productRefs.map(ref => transaction.get(ref))
            );

            const productData = [];
            const vendorIds = [];
            for (let index = 0; index < productSnapshots.length; index += 1) {
                const snapshot = productSnapshots[index];
                if (!snapshot.exists) {
                    throw new HttpsError("not-found", "One or more products in your cart are no longer available.");
                }

                const product = snapshot.data() || {};
                if (String(product.status || "").toUpperCase() !== "APPROVED") {
                    throw new HttpsError("failed-precondition", "A product in your cart is not currently approved for sale.");
                }

                const vendorId = cleanText(product.vendorId, "Product vendor", 150);
                const vendorPrice = Number(product.vendorPrice ?? product.price);
                const stock = Number(product.stockQuantity ?? product.stock);
                const requested = cartItems[index].quantity;

                if (!Number.isFinite(vendorPrice) || vendorPrice <= 0) {
                    throw new HttpsError("failed-precondition", "A product has an invalid vendor price and cannot be ordered.");
                }
                if (!Number.isInteger(stock) || stock < requested) {
                    throw new HttpsError("failed-precondition", "There is not enough stock for " + String(product.name || "a product") + ".");
                }

                productData.push({
                    productId: snapshot.id,
                    vendorId,
                    name: cleanText(product.name || product.productName, "Product name", 180),
                    category: cleanText(product.category || "Marketplace", "Product category", 100),
                    quantity: requested,
                    vendorPrice: money(vendorPrice),
                    imageUrl: String(product.imageUrl || "").slice(0, 2000),
                    packageWeightKg: product.packageWeightKg == null ? null : Number(product.packageWeightKg),
                    packageLengthCm: product.packageLengthCm == null ? null : Number(product.packageLengthCm),
                    packageWidthCm: product.packageWidthCm == null ? null : Number(product.packageWidthCm),
                    packageHeightCm: product.packageHeightCm == null ? null : Number(product.packageHeightCm)
                });
                vendorIds.push(vendorId);
            }

            const uniqueVendorIds = Array.from(new Set(vendorIds));
            if (uniqueVendorIds.length > 10) {
                throw new HttpsError("invalid-argument", "A single order can contain products from no more than 10 vendors.");
            }

            const vendorRefs = uniqueVendorIds.map(id => db.collection("vendors").doc(id));
            const vendorSnapshots = await Promise.all(
                vendorRefs.map(ref => transaction.get(ref))
            );
            const vendors = new Map();

            for (let index = 0; index < vendorSnapshots.length; index += 1) {
                const snapshot = vendorSnapshots[index];
                const vendor = snapshot.exists ? snapshot.data() || {} : {};
                const pickup = vendor.pickupLocation || {};
                if (
                    !snapshot.exists ||
                    String(vendor.status || "").toUpperCase() !== "APPROVED" ||
                    vendor.pickupLocationStatus !== "VERIFIED" ||
                    !pickup.addressLine ||
                    !Number.isFinite(Number(pickup.latitude)) ||
                    !Number.isFinite(Number(pickup.longitude))
                ) {
                    throw new HttpsError("failed-precondition", "A vendor in your cart has not completed its required pickup-location setup.");
                }
                vendors.set(snapshot.id, vendor);
            }

            let subtotal = 0;
            let platformFee = 0;
            const fulfilments = new Map();
            const orderItems = productData.map(product => {
                const lineSubtotal = money(product.vendorPrice * product.quantity);
                const unitPlatformFee = money(product.vendorPrice * PLATFORM_FEE_RATE);
                const linePlatformFee = money(unitPlatformFee * product.quantity);
                const unitCustomerPrice = money(product.vendorPrice + unitPlatformFee);
                const lineTotalBeforeDelivery = money(lineSubtotal + linePlatformFee);

                subtotal = money(subtotal + lineSubtotal);
                platformFee = money(platformFee + linePlatformFee);

                const item = {
                    productId: product.productId,
                    vendorId: product.vendorId,
                    vendorName: getVendorName(vendors.get(product.vendorId)),
                    name: product.name,
                    category: product.category,
                    imageUrl: product.imageUrl,
                    quantity: product.quantity,
                    packageWeightKg: product.packageWeightKg,
                    packageLengthCm: product.packageLengthCm,
                    packageWidthCm: product.packageWidthCm,
                    packageHeightCm: product.packageHeightCm,
                    vendorPrice: product.vendorPrice,
                    platformFeeRate: PLATFORM_FEE_RATE,
                    platformFee: linePlatformFee,
                    customerPrice: unitCustomerPrice,
                    lineSubtotal,
                    lineTotalBeforeDelivery
                };

                if (!fulfilments.has(product.vendorId)) {
                    fulfilments.set(product.vendorId, {
                        vendorId: product.vendorId,
                        vendorName: item.vendorName,
                        items: [],
                        subtotal: 0,
                        platformFee: 0
                    });
                }
                const fulfilment = fulfilments.get(product.vendorId);
                fulfilment.items.push(item);
                fulfilment.subtotal = money(fulfilment.subtotal + lineSubtotal);
                fulfilment.platformFee = money(fulfilment.platformFee + linePlatformFee);
                return item;
            });

            const productTotalBeforeDelivery = money(subtotal + platformFee);
            const vendorNames = Array.from(fulfilments.values()).map(item => item.vendorName);
            const now = admin.firestore.FieldValue.serverTimestamp();

            const order = {
                orderReference,
                customerId: uid,
                customerName,
                customerPhone,
                customerEmail,
                vendorId: uniqueVendorIds.length === 1 ? uniqueVendorIds[0] : null,
                vendorName: vendorNames.length === 1 ? vendorNames[0] : "Multiple vendors",
                vendorIds: uniqueVendorIds,
                vendorNames,
                vendorCount: uniqueVendorIds.length,
                items: orderItems,
                subtotal,
                platformFeeRate: PLATFORM_FEE_RATE,
                platformFee,
                vendorGross: subtotal,
                dreypellaPlatformRevenue: platformFee,
                productTotalBeforeDelivery,
                deliveryFee: null,
                total: null,
                deliveryAddress,
                customerNote,
                currency: "NGN",
                paymentMethod: null,
                paymentStatus: "NOT_DUE",
                status: "AWAITING_VENDOR_CONFIRMATION",
                orderStatus: "AWAITING_VENDOR_CONFIRMATION",
                fulfilmentStatus: "AWAITING_VENDOR_CONFIRMATION",
                deliveryQuoteStatus: "BLOCKED_PENDING_VENDOR_CONFIRMATION",
                createdAt: now,
                updatedAt: now
            };

            // Reserve inventory atomically so simultaneous checkouts cannot oversell.
            for (let index = 0; index < productSnapshots.length; index += 1) {
                const product = productSnapshots[index].data() || {};
                const currentStock = Number(product.stockQuantity ?? product.stock);
                transaction.update(productRefs[index], {
                    stockQuantity: currentStock - cartItems[index].quantity,
                    updatedAt: now
                });
            }

            order.stockReserved = true;
            order.stockRestoredAt = null;
            transaction.create(orderRef, order);

            for (const [vendorId, fulfilment] of fulfilments.entries()) {
                const fulfilmentRef = orderRef.collection("vendorFulfilments").doc(vendorId);
                transaction.create(fulfilmentRef, {
                    orderId: orderRef.id,
                    orderReference,
                    vendorId,
                    vendorName: fulfilment.vendorName,
                    customerName,
                    items: fulfilment.items,
                    subtotal: fulfilment.subtotal,
                    platformFee: fulfilment.platformFee,
                    status: "PENDING_CONFIRMATION",
                    readiness: "PENDING",
                    createdAt: now,
                    updatedAt: now
                });
            }

            transaction.create(idempotencyRef, {
                customerId: uid,
                requestId,
                orderId: orderRef.id,
                orderReference,
                status: "AWAITING_VENDOR_CONFIRMATION",
                createdAt: now
            });

            return {
                success: true,
                alreadyCreated: false,
                orderId: orderRef.id,
                orderReference,
                status: "AWAITING_VENDOR_CONFIRMATION",
                vendorCount: uniqueVendorIds.length,
                productTotalBeforeDelivery
            };
        });
    } catch (error) {
        if (error instanceof HttpsError) {
            throw error;
        }
        console.error("Marketplace order request failed:", error);
        throw new HttpsError("internal", "Unable to submit your order request. Please try again.");
    }
});


async function requireMarketplaceAdmin(uid) {
    const userRef = db.collection("users").doc(uid);
    const adminRef = db.collection("admins").doc(uid);
    const [userSnapshot, adminSnapshot] = await Promise.all([
        userRef.get(),
        adminRef.get()
    ]);
    const role = String(userSnapshot.data()?.role || "").toUpperCase();
    if (!adminSnapshot.exists && role !== "ADMIN" && role !== "SUPER_ADMIN") {
        throw new HttpsError("permission-denied", "Marketplace administrator access is required.");
    }
}

exports.updateMarketplaceVendorReadiness = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const orderId = cleanText(request.data?.orderId, "Order ID", 150);
    const readiness = String(request.data?.readiness || "").toUpperCase();
    if (!["READY", "UNAVAILABLE"].includes(readiness)) {
        throw new HttpsError("invalid-argument", "Choose READY or UNAVAILABLE.");
    }

    const vendorRef = db.collection("vendors").doc(uid);
    const orderRef = db.collection("marketplaceOrders").doc(orderId);
    const fulfilmentRef = orderRef.collection("vendorFulfilments").doc(uid);

    try {
        return await db.runTransaction(async transaction => {
            const [vendorSnapshot, orderSnapshot, fulfilmentSnapshot] = await Promise.all([
                transaction.get(vendorRef),
                transaction.get(orderRef),
                transaction.get(fulfilmentRef)
            ]);

            if (!vendorSnapshot.exists || String(vendorSnapshot.data()?.status || "").toUpperCase() !== "APPROVED") {
                throw new HttpsError("permission-denied", "An approved vendor account is required.");
            }
            if (readiness === "READY") {
                const pickup = vendorSnapshot.data()?.pickupLocation || {};
                if (vendorSnapshot.data()?.pickupLocationStatus !== "VERIFIED" || !pickup.addressLine || !Number.isFinite(Number(pickup.latitude)) || !Number.isFinite(Number(pickup.longitude))) {
                    throw new HttpsError("failed-precondition", "Save and validate your store pickup address and coordinates before confirming an order as ready.");
                }
            }
            if (!orderSnapshot.exists || !fulfilmentSnapshot.exists) {
                throw new HttpsError("not-found", "This vendor fulfilment was not found.");
            }

            const order = orderSnapshot.data() || {};
            const fulfilment = fulfilmentSnapshot.data() || {};
            if (fulfilment.vendorId !== uid) {
                throw new HttpsError("permission-denied", "You cannot update another vendor's fulfilment.");
            }
            if (fulfilment.status === readiness) {
                return { success: true, readiness, alreadyUpdated: true };
            }
            if (fulfilment.status !== "PENDING_CONFIRMATION") {
                throw new HttpsError("failed-precondition", "This fulfilment can no longer be changed.");
            }
            if (
                order.paymentStatus === "PAID" ||
                ["CONFIRMED", "VENDOR_UNAVAILABLE", "CANCELLED", "REFUNDED"].includes(String(order.orderStatus || "").toUpperCase())
            ) {
                throw new HttpsError("failed-precondition", "This order is no longer awaiting vendor confirmation.");
            }

            const allFulfilmentsQuery = orderRef.collection("vendorFulfilments");
            const allFulfilmentsSnapshot = await transaction.get(allFulfilmentsQuery);
            const allReady = readiness === "READY" && allFulfilmentsSnapshot.docs.every(doc => {
                if (doc.id === uid) return true;
                return String(doc.data()?.status || "").toUpperCase() === "READY";
            });

            let stockRestore = [];
            if (readiness === "UNAVAILABLE" && order.stockReserved === true && !order.stockRestoredAt) {
                const items = Array.isArray(order.items) ? order.items : [];
                const refs = items.map(item => db.collection("products").doc(String(item.productId || "")));
                const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)));
                stockRestore = snapshots.map((snapshot, index) => ({
                    ref: refs[index],
                    snapshot,
                    quantity: Number(items[index]?.quantity || 0)
                })).filter(entry => entry.snapshot.exists && Number.isInteger(entry.quantity) && entry.quantity > 0);
            }

            const now = admin.firestore.FieldValue.serverTimestamp();
            transaction.update(fulfilmentRef, {
                status: readiness,
                readiness,
                readinessUpdatedAt: now,
                updatedAt: now
            });

            if (readiness === "UNAVAILABLE") {
                for (const otherFulfilment of allFulfilmentsSnapshot.docs) {
                    if (otherFulfilment.id !== uid) {
                        transaction.update(otherFulfilment.ref, {
                            status: "CANCELLED",
                            readiness: "CANCELLED",
                            cancellationReason: "Another vendor cannot fulfil this order.",
                            updatedAt: now
                        });
                    }
                }
                for (const entry of stockRestore) {
                    const product = entry.snapshot.data() || {};
                    const currentStock = Number(product.stockQuantity ?? product.stock ?? 0);
                    transaction.update(entry.ref, {
                        stockQuantity: currentStock + entry.quantity,
                        updatedAt: now
                    });
                }
                transaction.update(orderRef, {
                    status: "VENDOR_UNAVAILABLE",
                    orderStatus: "VENDOR_UNAVAILABLE",
                    fulfilmentStatus: "VENDOR_UNAVAILABLE",
                    deliveryQuoteStatus: "BLOCKED_VENDOR_UNAVAILABLE",
                    stockReserved: false,
                    stockRestoredAt: now,
                    updatedAt: now
                });
            } else if (allReady) {
                transaction.update(orderRef, {
                    status: "AWAITING_DELIVERY_QUOTE",
                    orderStatus: "AWAITING_DELIVERY_QUOTE",
                    fulfilmentStatus: "ALL_VENDORS_READY",
                    deliveryQuoteStatus: "READY_FOR_QUOTE",
                    allVendorsReadyAt: now,
                    updatedAt: now
                });
            }

            return {
                success: true,
                readiness,
                allVendorsReady: allReady
            };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace vendor readiness update failed:", error);
        throw new HttpsError("internal", "Unable to update fulfilment readiness.");
    }
});

exports.createMarketplaceDeliveryQuote = onCall(async request => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
    await requireMarketplaceAdmin(request.auth.uid);

    const orderId = cleanText(request.data?.orderId, "Order ID", 150);
    const fulfilmentMethod = String(request.data?.fulfilmentMethod || "").toUpperCase();
    const notes = cleanText(request.data?.notes || "", "Quote notes", 1000, false);
    const manualFee = request.data?.deliveryFee == null ? null : Number(request.data.deliveryFee);
    if (!["DIRECT", "MANUAL", "HUB"].includes(fulfilmentMethod)) {
        throw new HttpsError("invalid-argument", "Choose DIRECT, HUB or MANUAL fulfilment.");
    }

    const orderRef = db.collection("marketplaceOrders").doc(orderId);
    let quoteData = { fulfilmentMethod, notes, partnerId: null, routePlan: null, hub: null, firstMilePlan: null, fee: null, partnerPercentage: 65, platformPercentage: 35 };
    let preflight = null;

    if (fulfilmentMethod === "DIRECT") {
        const partnerId = cleanText(request.data?.partnerId, "Delivery partner", 150);
        const [orderSnapshot, fulfilmentsSnapshot, partnerSnapshot, locationSnapshot, pricingSnapshot] = await Promise.all([
            orderRef.get(),
            orderRef.collection("vendorFulfilments").get(),
            db.collection("users").doc(partnerId).get(),
            db.collection("partnerLocations").doc(partnerId).get(),
            db.collection("settings").doc("pricing").get()
        ]);
        if (!orderSnapshot.exists) throw new HttpsError("not-found", "Marketplace order not found.");
        const order = orderSnapshot.data() || {};
        if (fulfilmentsSnapshot.empty || fulfilmentsSnapshot.docs.some(doc => doc.data()?.status !== "READY")) {
            throw new HttpsError("failed-precondition", "Every vendor must confirm readiness before quoting delivery.");
        }
        if (!order.deliveryAddress || !Number.isFinite(Number(order.deliveryAddress.latitude)) || !Number.isFinite(Number(order.deliveryAddress.longitude))) {
            throw new HttpsError("failed-precondition", "This order has no validated delivery destination coordinates. Request a manual quote instead.");
        }
        if (!partnerSnapshot.exists || !locationSnapshot.exists || !pricingSnapshot.exists) {
            throw new HttpsError("failed-precondition", "Partner location or delivery pricing is not configured. Use a manual quote.");
        }
        const partner = partnerSnapshot.data() || {};
        const location = locationSnapshot.data() || {};
        const role = String(partner.role || "").toUpperCase();
        if (!["WALKER", "RIDER", "DRIVER"].includes(role) || (partner.accountStatus && String(partner.accountStatus).toUpperCase() !== "ACTIVE") || partner.suspended === true || partner.disabled === true) {
            throw new HttpsError("failed-precondition", "Select an active Walker, Rider or Driver account.");
        }
        if (location.online !== true || location.available !== true || (location.role && String(location.role).toUpperCase() !== role)) {
            throw new HttpsError("failed-precondition", "The selected partner must be online and available.");
        }
        const origin = { latitude: Number(location.lat ?? location.latitude), longitude: Number(location.lon ?? location.longitude) };
        const lastUpdated = location.lastUpdated;
        if (!Number.isFinite(origin.latitude) || origin.latitude < -90 || origin.latitude > 90 || !Number.isFinite(origin.longitude) || origin.longitude < -180 || origin.longitude > 180 || !lastUpdated || typeof lastUpdated.toMillis !== "function" || Date.now() - lastUpdated.toMillis() < -10000 || Date.now() - lastUpdated.toMillis() > 60000) {
            throw new HttpsError("failed-precondition", "The selected partner GPS position is invalid or stale. Refresh partner location and try again.");
        }

        const vendorIds = Array.isArray(order.vendorIds) ? order.vendorIds : [];
        if (!vendorIds.length || vendorIds.length > 10) throw new HttpsError("failed-precondition", "Order vendor references are invalid.");
        const vendorSnapshots = await Promise.all(vendorIds.map(id => db.collection("vendors").doc(String(id)).get()));
        const pickups = vendorSnapshots.map((snapshot, index) => {
            if (!snapshot.exists) throw new HttpsError("failed-precondition", "A vendor pickup profile is missing.");
            const vendor = snapshot.data() || {};
            const pickup = vendor.pickupLocation || {};
            if (String(vendor.status || "").toUpperCase() !== "APPROVED" || vendor.pickupLocationStatus !== "VERIFIED" || !pickup.addressLine || !Number.isFinite(Number(pickup.latitude)) || !Number.isFinite(Number(pickup.longitude))) {
                throw new HttpsError("failed-precondition", "A vendor pickup profile is incomplete.");
            }
            return { vendorId: String(vendorIds[index]), vendorName: getVendorName(vendor), latitude: Number(pickup.latitude), longitude: Number(pickup.longitude) };
        });
        let routePlan;
        let price;
        try {
            routePlan = await buildDirectRoute({
                origin,
                pickups,
                destination: { latitude: Number(order.deliveryAddress.latitude), longitude: Number(order.deliveryAddress.longitude) }
            });
            price = calculateDirectDeliveryPrice({
                distanceKm: routePlan.distanceKm,
                items: order.items || [],
                role,
                pricing: pricingSnapshot.data() || {}
            });
        } catch (error) {
            throw new HttpsError("failed-precondition", error.message || "Automatic delivery pricing is unavailable. Use a manual quote.");
        }
        if (!notes) {
            throw new HttpsError("invalid-argument", "Add delivery instructions or operational notes for the direct route.");
        }
        quoteData = {
            fulfilmentMethod,
            notes,
            partnerId,
            partnerRole: role,
            partnerPercentage: price.partnerPercentage,
            platformPercentage: price.platformPercentage,
            fee: price.fee,
            routePlan: {
                ...routePlan,
                origin,
                originCapturedAt: lastUpdated,
                pickups: pickups.map(pickup => ({ vendorId: pickup.vendorId, vendorName: pickup.vendorName })),
                packageWeightKg: price.totalWeightKg,
                packageVolumeCm3: price.totalVolumeCm3,
                packageSizeFee: price.sizeFee,
                extraWeightFee: price.extraWeightFee,
                partnerPercentage: price.partnerPercentage,
                platformPercentage: price.platformPercentage
            }
        };
        preflight = { partnerId, origin, lastUpdated, role, pricingUpdatedAt: pricingSnapshot.data()?.updatedAt || null, vendorIds };
    } else if (fulfilmentMethod === "HUB") {
        const hubId = cleanText(request.data?.hubId, "Approved hub", 150);
        const firstMileResponsibility = String(request.data?.firstMileResponsibility || "").toUpperCase();
        const firstMilePayer = String(request.data?.firstMilePayer || "").toUpperCase();
        const firstMileCost = Number(request.data?.firstMileCost);
        const firstMileNotes = cleanText(request.data?.firstMileNotes || "", "Vendor-to-hub first-mile arrangement", 1000);
        if (!["VENDOR", "DREYPELLA", "THIRD_PARTY"].includes(firstMileResponsibility) || !["CUSTOMER", "VENDOR", "DREYPELLA"].includes(firstMilePayer)) {
            throw new HttpsError("invalid-argument", "Record who is responsible for the vendor-to-hub transport and who pays for it.");
        }
        if (!Number.isFinite(firstMileCost) || firstMileCost <= 0 || firstMileCost > 10000000) {
            throw new HttpsError("invalid-argument", "Enter the confirmed vendor-to-hub first-mile cost. It cannot be assumed free.");
        }
        if (!Number.isFinite(manualFee) || manualFee <= 0 || manualFee > 10000000) {
            throw new HttpsError("invalid-argument", "Enter a confirmed total delivery fee greater than zero.");
        }
        if (firstMilePayer === "CUSTOMER" && manualFee < firstMileCost) {
            throw new HttpsError("failed-precondition", "The customer delivery fee cannot be lower than the customer-paid first-mile cost.");
        }
        const hubSnapshot = await db.collection("marketplaceHubs").doc(hubId).get();
        if (!hubSnapshot.exists || String(hubSnapshot.data()?.status || "").toUpperCase() !== "APPROVED") {
            throw new HttpsError("failed-precondition", "Select an approved Marketplace hub.");
        }
        const hub = hubSnapshot.data() || {};
        const hubOrderSnapshot = await orderRef.get();
        const hubOrder = hubOrderSnapshot.data() || {};
        const totalWeightKg = (hubOrder.items || []).reduce((sum, item) => sum + Number(item.packageWeightKg || 0) * Number(item.quantity || 0), 0);
        const totalVolumeCm3 = (hubOrder.items || []).reduce((sum, item) => sum + Number(item.packageLengthCm || 0) * Number(item.packageWidthCm || 0) * Number(item.packageHeightCm || 0) * Number(item.quantity || 0), 0);
        if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0 || !Number.isFinite(totalVolumeCm3) || totalVolumeCm3 <= 0 || totalWeightKg > Number(hub.maxWeightKg) || totalVolumeCm3 > Number(hub.maxVolumeCm3)) {
            throw new HttpsError("failed-precondition", "The order package measurements are missing or exceed the approved hub capacity. Use a manual delivery arrangement.");
        }
        if (!notes) throw new HttpsError("invalid-argument", "Add the confirmed hub-to-customer delivery arrangement and fee basis.");
        quoteData.fee = money(manualFee);
        quoteData.hub = {
            hubId,
            name: String(hub.name || "Marketplace Hub"),
            addressLine: String(hub.addressLine || ""),
            city: String(hub.city || ""),
            state: String(hub.state || ""),
            country: String(hub.country || "Nigeria"),
            latitude: Number(hub.latitude),
            longitude: Number(hub.longitude),
            contactName: String(hub.contactName || ""),
            contactPhone: String(hub.contactPhone || ""),
            maxWeightKg: Number(hub.maxWeightKg),
            maxVolumeCm3: Number(hub.maxVolumeCm3)
        };
        quoteData.firstMilePlan = {
            responsibility: firstMileResponsibility,
            payer: firstMilePayer,
            cost: money(firstMileCost),
            notes: firstMileNotes
        };
        const settlementPricing = await db.collection("settings").doc("pricing").get();
        if (settlementPricing.exists) {
            const config = settlementPricing.data() || {};
            quoteData.partnerPercentage = Number(config.partnerPercentage ?? 65);
            quoteData.platformPercentage = Number(config.platformPercentage ?? 35);
        }
        if (!Number.isFinite(quoteData.partnerPercentage) || !Number.isFinite(quoteData.platformPercentage) || quoteData.partnerPercentage <= 0 || quoteData.platformPercentage < 0 || Math.abs(quoteData.partnerPercentage + quoteData.platformPercentage - 100) > 0.0001) {
            throw new HttpsError("failed-precondition", "Marketplace delivery revenue split is not configured correctly.");
        }
    } else {
        if (!Number.isFinite(manualFee) || manualFee <= 0 || manualFee > 10000000) {
            throw new HttpsError("invalid-argument", "Enter a confirmed delivery fee greater than zero.");
        }
        if (!notes) throw new HttpsError("invalid-argument", "Record the confirmed delivery arrangement and how the fee was established.");
        const settlementPricing = await db.collection("settings").doc("pricing").get();
        if (settlementPricing.exists) {
            const config = settlementPricing.data() || {};
            quoteData.partnerPercentage = Number(config.partnerPercentage ?? 65);
            quoteData.platformPercentage = Number(config.platformPercentage ?? 35);
        }
        if (!Number.isFinite(quoteData.partnerPercentage) || !Number.isFinite(quoteData.platformPercentage) || quoteData.partnerPercentage < 0 || quoteData.platformPercentage < 0 || Math.abs(quoteData.partnerPercentage + quoteData.platformPercentage - 100) > 0.0001) {
            throw new HttpsError("failed-precondition", "Marketplace delivery revenue split is not configured correctly.");
        }
        quoteData.fee = money(manualFee);
    }

    try {
        return await db.runTransaction(async transaction => {
            const [orderSnapshot, fulfilmentsSnapshot] = await Promise.all([
                transaction.get(orderRef),
                transaction.get(orderRef.collection("vendorFulfilments"))
            ]);
            if (!orderSnapshot.exists) throw new HttpsError("not-found", "Marketplace order not found.");
            const order = orderSnapshot.data() || {};
            const previousExpiry = order.deliveryQuote?.expiresAt;
            const expiredPendingQuote = order.deliveryQuoteStatus === "PENDING_CUSTOMER_ACCEPTANCE" && previousExpiry && typeof previousExpiry.toMillis === "function" && previousExpiry.toMillis() <= Date.now();
            const readyForFirstQuote = order.deliveryQuoteStatus === "READY_FOR_QUOTE" && order.orderStatus === "AWAITING_DELIVERY_QUOTE";
            const acceptedButUnpaidQuote = order.deliveryQuoteStatus === "ACCEPTED" && order.orderStatus === "AWAITING_PAYMENT" && order.paymentStatus !== "PAID";
            if (!readyForFirstQuote && !expiredPendingQuote && !acceptedButUnpaidQuote) throw new HttpsError("failed-precondition", "All vendors must be ready, and only an unpaid or expired quote can be reissued.");
            if (fulfilmentsSnapshot.empty || fulfilmentsSnapshot.docs.some(doc => doc.data()?.status !== "READY")) throw new HttpsError("failed-precondition", "Every vendor fulfilment must be READY before quoting delivery.");

            if (preflight) {
                const [partnerSnapshot, locationSnapshot, pricingSnapshot, ...vendorSnapshots] = await Promise.all([
                    transaction.get(db.collection("users").doc(preflight.partnerId)),
                    transaction.get(db.collection("partnerLocations").doc(preflight.partnerId)),
                    transaction.get(db.collection("settings").doc("pricing")),
                    ...preflight.vendorIds.map(id => transaction.get(db.collection("vendors").doc(String(id))))
                ]);
                const partner = partnerSnapshot.data() || {};
                const location = locationSnapshot.data() || {};
                const lastUpdated = location.lastUpdated;
                const currentLat = Number(location.lat ?? location.latitude);
                const currentLon = Number(location.lon ?? location.longitude);
                const currentAge = lastUpdated && typeof lastUpdated.toMillis === "function" ? Date.now() - lastUpdated.toMillis() : Infinity;
                const movedKm = Number.isFinite(currentLat) && Number.isFinite(currentLon)
                    ? distanceKm({ latitude: currentLat, longitude: currentLon }, preflight.origin)
                    : Infinity;
                if (!partnerSnapshot.exists || !locationSnapshot.exists || String(partner.role || "").toUpperCase() !== preflight.role || (partner.accountStatus && String(partner.accountStatus).toUpperCase() !== "ACTIVE") || partner.suspended === true || partner.disabled === true || location.online !== true || location.available !== true || currentAge < -10000 || currentAge > 60000 || movedKm > 0.25) {
                    throw new HttpsError("aborted", "The selected partner moved or became unavailable while the route was being priced. Refresh and quote again.");
                }
                if (preflight.pricingUpdatedAt && pricingSnapshot.data()?.updatedAt && typeof preflight.pricingUpdatedAt.toMillis === "function" && typeof pricingSnapshot.data().updatedAt.toMillis === "function" && preflight.pricingUpdatedAt.toMillis() !== pricingSnapshot.data().updatedAt.toMillis()) {
                    throw new HttpsError("aborted", "Delivery pricing changed while this quote was being prepared. Please try again.");
                }
                vendorSnapshots.forEach((snapshot, index) => {
                    const vendor = snapshot.exists ? snapshot.data() || {} : {};
                    if (!snapshot.exists || String(vendor.status || "").toUpperCase() !== "APPROVED" || vendor.pickupLocationStatus !== "VERIFIED") {
                        throw new HttpsError("failed-precondition", "A vendor pickup profile is no longer valid.");
                    }
                });
            }

            if (quoteData.hub) {
                const hubSnapshot = await transaction.get(db.collection("marketplaceHubs").doc(quoteData.hub.hubId));
                if (!hubSnapshot.exists || String(hubSnapshot.data()?.status || "").toUpperCase() !== "APPROVED") {
                    throw new HttpsError("failed-precondition", "The selected hub is no longer approved. Refresh the quote.");
                }
                const hub = hubSnapshot.data() || {};
                const hubLocationChanged = String(hub.name || "") !== quoteData.hub.name ||
                    String(hub.addressLine || "") !== quoteData.hub.addressLine ||
                    String(hub.city || "") !== quoteData.hub.city ||
                    String(hub.state || "") !== quoteData.hub.state ||
                    Number(hub.latitude) !== quoteData.hub.latitude ||
                    Number(hub.longitude) !== quoteData.hub.longitude;
                if (hubLocationChanged || Number(hub.maxWeightKg) < Number(quoteData.hub.maxWeightKg) || Number(hub.maxVolumeCm3) < Number(quoteData.hub.maxVolumeCm3)) {
                    throw new HttpsError("aborted", "Hub details or capacity changed while the quote was being prepared. Try again.");
                }
            }

            const total = money(Number(order.productTotalBeforeDelivery) + quoteData.fee);
            if (!Number.isFinite(total) || total <= quoteData.fee) throw new HttpsError("failed-precondition", "The order total could not be calculated safely.");
            const expiresAt = admin.firestore.Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
            const now = admin.firestore.FieldValue.serverTimestamp();
            transaction.update(orderRef, {
                deliveryFee: quoteData.fee,
                total,
                deliveryQuote: {
                    fee: quoteData.fee,
                    fulfilmentMethod: quoteData.fulfilmentMethod,
                    notes: quoteData.notes,
                    issuedBy: request.auth.uid,
                    issuedAt: now,
                    expiresAt,
                    partnerId: quoteData.partnerId || null,
                    partnerRole: quoteData.partnerRole || null,
                    partnerPercentage: quoteData.partnerPercentage,
                    platformPercentage: quoteData.platformPercentage,
                    hub: quoteData.hub || null,
                    firstMilePlan: quoteData.firstMilePlan || null,
                    routePlan: quoteData.routePlan || null
                },
                deliveryQuoteStatus: "PENDING_CUSTOMER_ACCEPTANCE",
                status: "AWAITING_CUSTOMER_QUOTE_ACCEPTANCE",
                orderStatus: "AWAITING_CUSTOMER_QUOTE_ACCEPTANCE",
                paymentStatus: "NOT_DUE",
                updatedAt: now
            });
            return { success: true, orderId, deliveryFee: quoteData.fee, total, fulfilmentMethod: quoteData.fulfilmentMethod, routePlan: quoteData.routePlan ? { distanceKm: quoteData.routePlan.distanceKm, durationMinutes: quoteData.routePlan.durationMinutes, orderedVendorNames: quoteData.routePlan.orderedVendorNames } : null, expiresAt: expiresAt.toDate().toISOString() };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace delivery quote failed:", error);
        throw new HttpsError("internal", "Unable to issue the delivery quote.");
    }
});

exports.acceptMarketplaceDeliveryQuote = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const orderId = cleanText(request.data?.orderId, "Order ID", 150);
    const orderRef = db.collection("marketplaceOrders").doc(orderId);
    const jobRef = db.collection("marketplaceDeliveryJobs").doc(orderId);

    try {
        return await db.runTransaction(async transaction => {
            const [orderSnapshot, jobSnapshot] = await Promise.all([
                transaction.get(orderRef),
                transaction.get(jobRef)
            ]);
            if (!orderSnapshot.exists) {
                throw new HttpsError("not-found", "Marketplace order not found.");
            }
            const order = orderSnapshot.data() || {};
            if (order.customerId !== uid) {
                throw new HttpsError("permission-denied", "You can accept only your own delivery quote.");
            }
            if (order.deliveryQuoteStatus !== "PENDING_CUSTOMER_ACCEPTANCE" || order.orderStatus !== "AWAITING_CUSTOMER_QUOTE_ACCEPTANCE") {
                throw new HttpsError("failed-precondition", "There is no pending delivery quote to accept.");
            }

            const expiresAt = order.deliveryQuote?.expiresAt;
            if (!expiresAt || typeof expiresAt.toMillis !== "function" || expiresAt.toMillis() <= Date.now()) {
                throw new HttpsError("failed-precondition", "This delivery quote has expired. Please request a new quote.");
            }
            const total = Number(order.total);
            if (!Number.isFinite(total) || total <= 0 || Number(order.deliveryFee) <= 0) {
                throw new HttpsError("failed-precondition", "The delivery quote total is invalid.");
            }

            const now = admin.firestore.FieldValue.serverTimestamp();
            if (!jobSnapshot.exists) {
                transaction.create(jobRef, {
                    orderId,
                    orderReference: order.orderReference || orderId,
                    customerId: uid,
                    vendorIds: Array.isArray(order.vendorIds) ? order.vendorIds : [],
                    vendorNames: Array.isArray(order.vendorNames) ? order.vendorNames : [],
                    deliveryAddress: order.deliveryAddress || {},
                    items: Array.isArray(order.items) ? order.items : [],
                    deliveryFee: Number(order.deliveryFee),
                    fulfilmentMethod: order.deliveryQuote?.fulfilmentMethod || "MANUAL",
                    partnerId: order.deliveryQuote?.partnerId || null,
                    hub: order.deliveryQuote?.hub || null,
                    firstMilePlan: order.deliveryQuote?.firstMilePlan || null,
                    routePlan: order.deliveryQuote?.routePlan || null,
                    status: "AWAITING_PARTNER_ASSIGNMENT",
                    assignedPartnerId: null,
                    createdAt: now,
                    updatedAt: now
                });
            } else {
                const existingJob = jobSnapshot.data() || {};
                if (existingJob.orderId !== orderId || existingJob.customerId !== uid) {
                    throw new HttpsError("already-exists", "A conflicting delivery job already exists for this order.");
                }
            }
            transaction.update(orderRef, {
                deliveryQuoteStatus: "ACCEPTED",
                orderStatus: "PENDING_PAYMENT",
                status: "PENDING_PAYMENT",
                paymentStatus: "UNPAID",
                deliveryQuoteAcceptedAt: now,
                updatedAt: now
            });

            return { success: true, orderId, total };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace quote acceptance failed:", error);
        throw new HttpsError("internal", "Unable to accept the delivery quote.");
    }
});


exports.cancelMarketplaceOrder = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    await requireMarketplaceAdmin(request.auth.uid);

    const orderId = cleanText(request.data?.orderId, "Order ID", 150);
    const reason = cleanText(request.data?.reason || "Cancelled by Marketplace administrator", "Cancellation reason", 500, false);
    const orderRef = db.collection("marketplaceOrders").doc(orderId);

    try {
        return await db.runTransaction(async transaction => {
            const orderSnapshot = await transaction.get(orderRef);
            if (!orderSnapshot.exists) {
                throw new HttpsError("not-found", "Marketplace order not found.");
            }
            const order = orderSnapshot.data() || {};
            if (order.paymentStatus === "PAID" || order.orderStatus === "CONFIRMED") {
                throw new HttpsError("failed-precondition", "Paid orders must follow the refund workflow and cannot be cancelled here.");
            }
            if (["CANCELLED", "VENDOR_UNAVAILABLE"].includes(String(order.orderStatus || "").toUpperCase())) {
                return { success: true, alreadyCancelled: true };
            }

            const fulfilmentsQuery = orderRef.collection("vendorFulfilments");
            const fulfilmentsSnapshot = await transaction.get(fulfilmentsQuery);
            const items = Array.isArray(order.items) ? order.items : [];
            const shouldRestore = order.stockReserved === true && !order.stockRestoredAt;
            const productRefs = shouldRestore
                ? items.map(item => db.collection("products").doc(String(item.productId || "")))
                : [];
            const productSnapshots = shouldRestore
                ? await Promise.all(productRefs.map(ref => transaction.get(ref)))
                : [];

            const now = admin.firestore.FieldValue.serverTimestamp();
            if (shouldRestore) {
                for (let index = 0; index < productSnapshots.length; index += 1) {
                    const snapshot = productSnapshots[index];
                    if (!snapshot.exists) continue;
                    const product = snapshot.data() || {};
                    const quantity = Number(items[index]?.quantity || 0);
                    if (!Number.isInteger(quantity) || quantity <= 0) continue;
                    const currentStock = Number(product.stockQuantity ?? product.stock ?? 0);
                    transaction.update(productRefs[index], {
                        stockQuantity: currentStock + quantity,
                        updatedAt: now
                    });
                }
            }

            for (const fulfilmentDoc of fulfilmentsSnapshot.docs) {
                transaction.update(fulfilmentDoc.ref, {
                    status: "CANCELLED",
                    readiness: "CANCELLED",
                    cancellationReason: reason,
                    updatedAt: now
                });
            }

            transaction.update(orderRef, {
                status: "CANCELLED",
                orderStatus: "CANCELLED",
                fulfilmentStatus: "CANCELLED",
                deliveryQuoteStatus: "CANCELLED",
                cancellationReason: reason,
                cancelledBy: request.auth.uid,
                cancelledAt: now,
                stockReserved: shouldRestore ? false : order.stockReserved || false,
                stockRestoredAt: shouldRestore ? now : (order.stockRestoredAt || null),
                updatedAt: now
            });

            return { success: true, cancelled: true, stockRestored: shouldRestore };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace cancellation failed:", error);
        throw new HttpsError("internal", "Unable to cancel this Marketplace order.");
    }
});


exports.saveVendorPickupLocation = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const data = request.data || {};
    const userRef = db.collection("users").doc(uid);
    const vendorRef = db.collection("vendors").doc(uid);

    const [userSnapshot, vendorSnapshot] = await Promise.all([userRef.get(), vendorRef.get()]);
    const user = userSnapshot.data() || {};
    const vendor = vendorSnapshot.data() || {};

    if (String(user.role || "").toUpperCase() !== "VENDOR" || user.partnerAgreementAccepted !== true || String(user.agreementRole || "").toUpperCase() !== "VENDOR") {
        throw new HttpsError("permission-denied", "An accepted vendor partner agreement is required.");
    }
    if (!vendorSnapshot.exists || String(vendor.status || "").toUpperCase() !== "APPROVED") {
        throw new HttpsError("failed-precondition", "Your vendor account must be approved before saving a pickup location.");
    }

    if (data.latitude === undefined || data.latitude === null || String(data.latitude).trim() === "" || data.longitude === undefined || data.longitude === null || String(data.longitude).trim() === "") {
        throw new HttpsError("invalid-argument", "Both pickup coordinates are required.");
    }
    const latitude = Number(data.latitude);
    const longitude = Number(data.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new HttpsError("invalid-argument", "Enter valid pickup latitude and longitude coordinates.");
    }

    const pickupLocation = {
        addressLine: cleanText(data.addressLine, "Pickup address", 250),
        landmark: cleanText(data.landmark || "", "Landmark", 180, false),
        city: cleanText(data.city, "City", 100),
        state: cleanText(data.state, "State", 100),
        country: cleanText(data.country || "Nigeria", "Country", 100),
        latitude,
        longitude,
        contactName: cleanText(data.contactName || user.name || "", "Pickup contact name", 120),
        contactPhone: cleanText(data.contactPhone || user.phone || "", "Pickup contact phone", 30),
        instructions: cleanText(data.instructions || "", "Pickup instructions", 500, false),
        submittedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    await vendorRef.update({
        pickupLocation,
        pickupLocationStatus: "VERIFIED",
        pickupLocationValidation: "FIELDS_VALIDATED_NOT_PHYSICALLY_VERIFIED",
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    const walletRef = db.collection("wallets").doc(uid);
    const walletSnapshot = await walletRef.get();
    if (walletSnapshot.exists) {
        await walletRef.update({
            walletType: "VENDOR",
            currency: "NGN",
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
    } else {
        await walletRef.set({
            userId: uid,
            walletType: "VENDOR",
            currency: "NGN",
            availableBalance: 0,
            pendingWithdrawal: 0,
            lifetimeEarned: 0,
            totalEarnings: 0,
            withdrawableBalance: 0,
            status: "ACTIVE",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
    }

    return { success: true, pickupLocationStatus: "VERIFIED" };
});


exports.assignMarketplaceDeliveryPartner = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    await requireMarketplaceAdmin(request.auth.uid);

    const jobId = cleanText(request.data?.jobId, "Delivery job ID", 150);
    const partnerId = cleanText(request.data?.partnerId, "Delivery partner ID", 150);
    const jobRef = db.collection("marketplaceDeliveryJobs").doc(jobId);
    const orderRef = db.collection("marketplaceOrders").doc(jobId);
    const partnerRef = db.collection("users").doc(partnerId);
    const locationRef = db.collection("partnerLocations").doc(partnerId);
    const secretRef = db.collection("marketplaceDeliveryJobSecrets").doc(jobId);

    try {
        return await db.runTransaction(async transaction => {
            const [jobSnapshot, orderSnapshot, partnerSnapshot, locationSnapshot, secretSnapshot] = await Promise.all([
                transaction.get(jobRef),
                transaction.get(orderRef),
                transaction.get(partnerRef),
                transaction.get(locationRef),
                transaction.get(secretRef)
            ]);
            if (!jobSnapshot.exists || !orderSnapshot.exists) {
                throw new HttpsError("not-found", "Paid Marketplace delivery job not found.");
            }
            const job = jobSnapshot.data() || {};
            const order = orderSnapshot.data() || {};
            const partner = partnerSnapshot.exists ? partnerSnapshot.data() || {} : {};
            const location = locationSnapshot.exists ? locationSnapshot.data() || {} : {};
            const role = String(partner.role || "").toUpperCase();
            if (!["WALKER", "RIDER", "DRIVER"].includes(role)) {
                throw new HttpsError("failed-precondition", "The selected account is not an approved delivery partner role.");
            }
            if ((partner.accountStatus && String(partner.accountStatus).toUpperCase() !== "ACTIVE") || partner.suspended === true || partner.disabled === true) {
                throw new HttpsError("failed-precondition", "The selected delivery partner account is not operational.");
            }
            if (location.role && String(location.role).toUpperCase() !== role) {
                throw new HttpsError("failed-precondition", "The partner location record does not match the selected account role.");
            }
            if (order.paymentStatus !== "PAID" || order.deliveryQuoteStatus !== "ACCEPTED") {
                throw new HttpsError("failed-precondition", "Only paid orders with an accepted delivery quote can be assigned.");
            }
            if (job.status !== "AWAITING_PARTNER_ASSIGNMENT" || job.assignedPartnerId) {
                throw new HttpsError("failed-precondition", "This delivery job is already assigned or no longer awaiting assignment.");
            }
            if (!locationSnapshot.exists || location.online !== true || location.available !== true) {
                throw new HttpsError("failed-precondition", "The selected partner is not currently online and available.");
            }
            const latitude = Number(location.lat ?? location.latitude);
            const longitude = Number(location.lon ?? location.longitude);
            const lastUpdated = location.lastUpdated;
            if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 || !lastUpdated || typeof lastUpdated.toMillis !== "function") {
                throw new HttpsError("failed-precondition", "The selected partner location is invalid or has no timestamp.");
            }
            const locationAge = Date.now() - lastUpdated.toMillis();
            if (locationAge < -10000 || locationAge > 60000) {
                throw new HttpsError("failed-precondition", "The selected partner GPS location is stale. Wait for a fresh location update.");
            }

            const vendorIds = Array.isArray(job.vendorIds) ? job.vendorIds : [];
            if (!vendorIds.length || vendorIds.length > 10) {
                throw new HttpsError("failed-precondition", "The delivery job has invalid vendor references.");
            }
            let pickups;
            if (String(job.fulfilmentMethod || "").toUpperCase() === "HUB") {
                const hubId = String(job.hub?.hubId || "");
                const hubRef = db.collection("marketplaceHubs").doc(hubId);
                const hubSnapshot = await transaction.get(hubRef);
                if (!hubSnapshot.exists || String(hubSnapshot.data()?.status || "").toUpperCase() !== "APPROVED") {
                    throw new HttpsError("failed-precondition", "The assigned Marketplace hub is no longer approved.");
                }
                const hub = hubSnapshot.data() || {};
                const quotedHub = job.hub || {};
                if (String(hub.name || "") !== String(quotedHub.name || "") || String(hub.addressLine || "") !== String(quotedHub.addressLine || "") || Number(hub.latitude) !== Number(quotedHub.latitude) || Number(hub.longitude) !== Number(quotedHub.longitude)) {
                    throw new HttpsError("failed-precondition", "The approved hub location changed after intake. Contact an administrator before assigning a partner.");
                }
                pickups = [{
                    vendorId: null,
                    vendorName: String(hub.name || "Marketplace Hub"),
                    addressLine: String(hub.addressLine || ""),
                    landmark: "",
                    city: String(hub.city || ""),
                    state: String(hub.state || ""),
                    country: String(hub.country || "Nigeria"),
                    latitude: Number(hub.latitude),
                    longitude: Number(hub.longitude),
                    contactName: String(hub.contactName || ""),
                    contactPhone: String(hub.contactPhone || ""),
                    instructions: "Collect the consolidated Marketplace order from the hub. Vendor-to-hub intake was confirmed by Dreypella."
                }];
            } else {
                const vendorRefs = vendorIds.map(id => db.collection("vendors").doc(String(id)));
                const vendorSnapshots = await Promise.all(vendorRefs.map(ref => transaction.get(ref)));
                pickups = vendorSnapshots.map((snapshot, index) => {
                    if (!snapshot.exists) throw new HttpsError("failed-precondition", "A vendor pickup profile is missing.");
                    const vendor = snapshot.data() || {};
                    const pickup = vendor.pickupLocation || {};
                    if (String(vendor.status || "").toUpperCase() !== "APPROVED" || vendor.pickupLocationStatus !== "VERIFIED" || !pickup.addressLine) {
                        throw new HttpsError("failed-precondition", "A vendor pickup location has not been validated.");
                    }
                    return {
                        vendorId: vendorIds[index],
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
            }

            const now = admin.firestore.FieldValue.serverTimestamp();
            if (secretSnapshot.exists) {
                throw new HttpsError("already-exists", "A delivery verification code already exists for this job.");
            }
            const deliveryOtp = String(crypto.randomInt(100000, 1000000));
            transaction.create(secretRef, {
                deliveryOtp,
                deliveryOtpHash: crypto.createHash("sha256").update(deliveryOtp).digest("hex"),
                attempts: 0,
                createdAt: now,
                updatedAt: now
            });
            transaction.update(jobRef, {
                status: "PARTNER_ASSIGNED",
                assignedPartnerId: partnerId,
                assignedPartnerName: String(partner.name || partner.displayName || "Delivery Partner"),
                assignedPartnerRole: role,
                assignedPartnerLocation: { latitude, longitude, capturedAt: lastUpdated },
                pickups,
                assignedBy: request.auth.uid,
                assignedAt: now,
                updatedAt: now
            });
            transaction.update(orderRef, {
                deliveryStatus: "PARTNER_ASSIGNED",
                deliveryPartnerId: partnerId,
                deliveryPartnerName: String(partner.name || partner.displayName || "Delivery Partner"),
                updatedAt: now
            });
            transaction.update(locationRef, {
                available: false,
                assignedJobId: jobId,
                updatedAt: now
            });

            return { success: true, jobId, partnerId, partnerRole: role };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace delivery partner assignment failed:", error);
        throw new HttpsError("internal", "Unable to assign this delivery partner.");
    }
});


exports.markMarketplaceDeliveryInTransit = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    const uid = request.auth.uid;
    const jobId = cleanText(request.data?.jobId, "Delivery job ID", 150);
    const jobRef = db.collection("marketplaceDeliveryJobs").doc(jobId);
    const orderRef = db.collection("marketplaceOrders").doc(jobId);
    try {
        return await db.runTransaction(async transaction => {
            const [jobSnapshot, orderSnapshot, partnerSnapshot] = await Promise.all([
                transaction.get(jobRef),
                transaction.get(orderRef),
                transaction.get(db.collection("users").doc(uid))
            ]);
            if (!jobSnapshot.exists || !orderSnapshot.exists) {
                throw new HttpsError("not-found", "Marketplace delivery job not found.");
            }
            const job = jobSnapshot.data() || {};
            const partner = partnerSnapshot.data() || {};
            if (!["WALKER", "RIDER", "DRIVER"].includes(String(partner.role || "").toUpperCase()) || job.assignedPartnerId !== uid) {
                throw new HttpsError("permission-denied", "Only the assigned delivery partner can update this job.");
            }
            if (job.status !== "PARTNER_ASSIGNED") {
                throw new HttpsError("failed-precondition", "This job is not awaiting pickup confirmation.");
            }
            const now = admin.firestore.FieldValue.serverTimestamp();
            transaction.update(jobRef, { status: "IN_TRANSIT", pickupsCollectedAt: now, updatedAt: now });
            transaction.update(orderRef, { deliveryStatus: "IN_TRANSIT", updatedAt: now });
            return { success: true, jobId, status: "IN_TRANSIT" };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace pickup confirmation failed:", error);
        throw new HttpsError("internal", "Unable to update the Marketplace delivery status.");
    }
});

exports.getMarketplaceDeliveryOtp = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    const orderId = cleanText(request.data?.orderId, "Order ID", 150);
    const [orderSnapshot, jobSnapshot, secretSnapshot] = await Promise.all([
        db.collection("marketplaceOrders").doc(orderId).get(),
        db.collection("marketplaceDeliveryJobs").doc(orderId).get(),
        db.collection("marketplaceDeliveryJobSecrets").doc(orderId).get()
    ]);
    if (!orderSnapshot.exists || !jobSnapshot.exists || !secretSnapshot.exists) {
        throw new HttpsError("not-found", "Marketplace delivery details are not available yet.");
    }
    const order = orderSnapshot.data() || {};
    const job = jobSnapshot.data() || {};
    const secret = secretSnapshot.data() || {};
    if (order.customerId !== request.auth.uid) {
        throw new HttpsError("permission-denied", "You can view the delivery code only for your own order.");
    }
    if (order.paymentStatus !== "PAID" || String(job.status || "").toUpperCase() !== "IN_TRANSIT") {
        throw new HttpsError("failed-precondition", "The delivery code becomes available after a partner has been assigned.");
    }
    if (!/^\d{6}$/.test(String(secret.deliveryOtp || ""))) {
        throw new HttpsError("failed-precondition", "The delivery verification code is unavailable. Contact Dreypella.");
    }
    return { success: true, deliveryOtp: String(secret.deliveryOtp) };
});


exports.completeMarketplaceDeliveryJob = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    const uid = request.auth.uid;
    const jobId = cleanText(request.data?.jobId, "Delivery job ID", 150);
    const otp = cleanText(request.data?.deliveryOtp, "Delivery verification code", 6);
    if (!/^\d{6}$/.test(otp)) {
        throw new HttpsError("invalid-argument", "Enter the six-digit delivery verification code.");
    }
    const jobRef = db.collection("marketplaceDeliveryJobs").doc(jobId);
    const orderRef = db.collection("marketplaceOrders").doc(jobId);
    const secretRef = db.collection("marketplaceDeliveryJobSecrets").doc(jobId);

    try {
        const completionResult = await db.runTransaction(async transaction => {
            const partnerLocationRef = db.collection("partnerLocations").doc(uid);
            const [jobSnapshot, orderSnapshot, secretSnapshot, partnerSnapshot, partnerLocationSnapshot, pricingSnapshot, activeDeliverySnapshot, activeMarketplaceSnapshot] = await Promise.all([
                transaction.get(jobRef),
                transaction.get(orderRef),
                transaction.get(secretRef),
                transaction.get(db.collection("users").doc(uid)),
                transaction.get(partnerLocationRef),
                transaction.get(db.collection("settings").doc("pricing")),
                transaction.get(db.collection("deliveries").where("partnerId", "==", uid).where("status", "in", ["PARTNER_ASSIGNED", "PICKED_UP", "IN_TRANSIT"]).limit(2)),
                transaction.get(db.collection("marketplaceDeliveryJobs").where("assignedPartnerId", "==", uid))
            ]);
            if (!jobSnapshot.exists || !orderSnapshot.exists || !secretSnapshot.exists) {
                throw new HttpsError("not-found", "Marketplace delivery job not found.");
            }
            const job = jobSnapshot.data() || {};
            const order = orderSnapshot.data() || {};
            const secret = secretSnapshot.data() || {};
            const partner = partnerSnapshot.data() || {};
            if (!["WALKER", "RIDER", "DRIVER"].includes(String(partner.role || "").toUpperCase()) || (partner.accountStatus && String(partner.accountStatus).toUpperCase() !== "ACTIVE") || partner.suspended === true || partner.disabled === true) {
                throw new HttpsError("permission-denied", "An active delivery partner account is required.");
            }
            if (!partnerLocationSnapshot.exists) {
                throw new HttpsError("failed-precondition", "Partner availability record is missing. Refresh partner availability before completing delivery.");
            }
            if (job.assignedPartnerId !== uid) {
                throw new HttpsError("permission-denied", "Only the assigned delivery partner can complete this job.");
            }
            if (String(job.status || "").toUpperCase() !== "IN_TRANSIT") {
                throw new HttpsError("failed-precondition", "This delivery job is not awaiting completion.");
            }
            if (Number(secret.attempts || 0) >= 5) {
                throw new HttpsError("resource-exhausted", "Too many incorrect delivery code attempts. Contact Dreypella support.");
            }
            const suppliedHash = crypto.createHash("sha256").update(otp).digest("hex");
            if (!secret.deliveryOtpHash || suppliedHash !== secret.deliveryOtpHash) {
                transaction.update(secretRef, { attempts: Number(secret.attempts || 0) + 1, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
                return { success: false, invalidCode: true };
            }
            if (order.paymentStatus !== "PAID") {
                throw new HttpsError("failed-precondition", "This Marketplace order has not been paid.");
            }
            const fulfilmentsSnapshot = await transaction.get(orderRef.collection("vendorFulfilments"));
            const fulfilmentEntries = fulfilmentsSnapshot.docs.map(doc => ({ ref: doc.ref, id: doc.id, data: doc.data() || {} }));
            const marketplaceCommission = money(fulfilmentEntries.reduce(
                (sum, entry) => sum + Number(entry.data.platformFee || 0),
                0
            ));
            if (!fulfilmentEntries.length || fulfilmentEntries.some(entry => entry.data.status !== "READY" && entry.data.status !== "IN_TRANSIT")) {
                throw new HttpsError("failed-precondition", "Vendor fulfilment records are incomplete or not ready for settlement.");
            }
            const deliveryFee = money(Number(order.deliveryFee || 0));
            if (deliveryFee <= 0) throw new HttpsError("failed-precondition", "The paid delivery fee is invalid.");
            const pricing = pricingSnapshot.exists ? pricingSnapshot.data() || {} : {};
            const partnerPercentage = Number(order.deliveryQuote?.partnerPercentage ?? order.deliveryQuote?.routePlan?.partnerPercentage ?? pricing.partnerPercentage ?? 65);
            const platformPercentage = Number(order.deliveryQuote?.platformPercentage ?? order.deliveryQuote?.routePlan?.platformPercentage ?? pricing.platformPercentage ?? 35);
            if (!Number.isFinite(partnerPercentage) || !Number.isFinite(platformPercentage) || partnerPercentage < 0 || platformPercentage < 0 || Math.abs(partnerPercentage + platformPercentage - 100) > 0.0001) {
                throw new HttpsError("failed-precondition", "Marketplace delivery settlement percentages are not configured correctly.");
            }
            const firstMilePlan = order.deliveryQuote?.firstMilePlan || null;
            let settlement;
            try {
                settlement = calculateDeliverySettlement({
                    deliveryFee,
                    partnerPercentage,
                    platformPercentage,
                    firstMilePlan
                });
            } catch (error) {
                throw new HttpsError("failed-precondition", error.message || "Marketplace delivery settlement could not be calculated.");
            }
            const firstMileCost = settlement.firstMileCost;
            const firstMilePayer = settlement.firstMilePayer;
            const firstMileCustomerPassThrough = settlement.firstMileCustomerPassThrough;
            const finalMileSettlementBase = settlement.finalMileBase;
            const partnerEarnings = settlement.partnerEarnings;
            const platformGrossEarnings = settlement.platformGrossEarnings;
            const platformFirstMileExpense = settlement.platformFirstMileExpense;
            const deliveryPlatformEarnings = settlement.platformEarnings;
            const platformEarnings = money(deliveryPlatformEarnings + marketplaceCommission);
            if (partnerEarnings <= 0) throw new HttpsError("failed-precondition", "The delivery partner share is invalid.");

            const credits = new Map();
            for (const entry of fulfilmentEntries) {
                const amount = money(Number(entry.data.subtotal || 0));
                if (amount <= 0) throw new HttpsError("failed-precondition", "A vendor fulfilment has an invalid payable amount.");
                credits.set(entry.id, {
                    userId: entry.id,
                    amount: money((credits.get(entry.id)?.amount || 0) + amount),
                    categories: [...(credits.get(entry.id)?.categories || []), { category: "MARKETPLACE_SALE", amount, vendorId: entry.id, platformFee: money(Number(entry.data.platformFee || 0)) }]
                });
            }
            const partnerCredit = credits.get(uid) || { userId: uid, amount: 0, categories: [] };
            partnerCredit.amount = money(partnerCredit.amount + partnerEarnings);
            partnerCredit.categories.push({ category: "MARKETPLACE_DELIVERY_EARNINGS", amount: partnerEarnings, partnerPercentage, platformPercentage });
            credits.set(uid, partnerCredit);

            const creditEntries = Array.from(credits.values());
            const walletRefs = creditEntries.map(entry => db.collection("wallets").doc(entry.userId));
            const walletTransactionRefs = [
                ...fulfilmentEntries.map(entry => db.collection("walletTransactions").doc("MP-SELLER-" + jobId + "-" + entry.id)),
                db.collection("walletTransactions").doc("MP-PARTNER-" + jobId + "-" + uid)
            ];
            const platformSettlementRef = db.collection("marketplaceDeliverySettlements").doc(jobId);
            const [walletSnapshots, walletTransactionSnapshots, platformSettlementSnapshot] = await Promise.all([
                Promise.all(walletRefs.map(ref => transaction.get(ref))),
                Promise.all(walletTransactionRefs.map(ref => transaction.get(ref))),
                transaction.get(platformSettlementRef)
            ]);
            if (walletTransactionSnapshots.some(snapshot => snapshot.exists) || platformSettlementSnapshot.exists) {
                throw new HttpsError("failed-precondition", "Marketplace earnings for this delivery were already settled. Contact Dreypella support.");
            }
            const now = admin.firestore.FieldValue.serverTimestamp();

            for (let index = 0; index < creditEntries.length; index += 1) {
                const entry = creditEntries[index];
                const wallet = walletSnapshots[index].exists ? walletSnapshots[index].data() || {} : {};
                const balanceBefore = money(wallet.availableBalance || 0);
                const balanceAfter = money(balanceBefore + entry.amount);
                const lifetimeEarned = money(Number(wallet.lifetimeEarned ?? wallet.totalEarnings ?? 0) + entry.amount);
                const totalEarnings = money(Number(wallet.totalEarnings || 0) + entry.amount);
                const withdrawableBalance = money(Number(wallet.withdrawableBalance ?? wallet.availableBalance ?? 0) + entry.amount);
                const roles = entry.categories.map(item => item.category);
                const walletType = roles.includes("MARKETPLACE_SALE") && roles.includes("MARKETPLACE_DELIVERY_EARNINGS")
                    ? "MULTI_ROLE"
                    : roles.includes("MARKETPLACE_DELIVERY_EARNINGS") ? "PARTNER" : "VENDOR";
                transaction.set(walletRefs[index], {
                    userId: entry.userId,
                    walletType: wallet.walletType || walletType,
                    currency: "NGN",
                    status: wallet.status || "ACTIVE",
                    availableBalance: balanceAfter,
                    lifetimeEarned,
                    totalEarnings,
                    withdrawableBalance,
                    pendingWithdrawal: Number(wallet.pendingWithdrawal || 0),
                    updatedAt: now,
                    ...(!walletSnapshots[index].exists ? { createdAt: now } : {})
                }, { merge: true });
            }

            for (const entry of fulfilmentEntries) {
                const amount = money(Number(entry.data.subtotal || 0));
                const walletIndex = creditEntries.findIndex(item => item.userId === entry.id);
                const priorWalletBalance = money(walletSnapshots[walletIndex].data()?.availableBalance || 0);
                const balanceBefore = priorWalletBalance;
                const balanceAfter = money(balanceBefore + amount);
                const transactionRef = db.collection("walletTransactions").doc("MP-SELLER-" + jobId + "-" + entry.id);
                transaction.create(transactionRef, {
                    transactionId: transactionRef.id,
                    userId: entry.id,
                    walletId: entry.id,
                    type: "CREDIT",
                    direction: "CREDIT",
                    category: "MARKETPLACE_SALE",
                    amount,
                    balanceBefore,
                    balanceAfter,
                    reference: order.orderReference || jobId,
                    description: "Marketplace sale earnings for order " + String(order.orderReference || jobId),
                    status: "COMPLETED",
                    metadata: { orderId: jobId, vendorId: entry.id, platformFee: money(Number(entry.data.platformFee || 0)) },
                    createdAt: now
                });
            }
            const partnerTransactionRef = db.collection("walletTransactions").doc("MP-PARTNER-" + jobId + "-" + uid);
            const partnerWalletIndex = creditEntries.findIndex(item => item.userId === uid);
            const partnerPriorBalance = money(walletSnapshots[partnerWalletIndex].data()?.availableBalance || 0);
            const vendorCreditsToPartner = money(fulfilmentEntries.filter(entry => entry.id === uid).reduce((sum, entry) => sum + Number(entry.data.subtotal || 0), 0));
            transaction.create(partnerTransactionRef, {
                transactionId: partnerTransactionRef.id,
                userId: uid,
                walletId: uid,
                type: "CREDIT",
                direction: "CREDIT",
                category: "MARKETPLACE_DELIVERY_EARNINGS",
                amount: partnerEarnings,
                balanceBefore: money(partnerPriorBalance + vendorCreditsToPartner),
                balanceAfter: money(partnerPriorBalance + vendorCreditsToPartner + partnerEarnings),
                reference: order.orderReference || jobId,
                description: "Marketplace delivery partner earnings for order " + String(order.orderReference || jobId),
                status: "COMPLETED",
                metadata: { orderId: jobId, partnerId: uid, deliveryFee, finalMileSettlementBase, partnerPercentage, platformPercentage },
                createdAt: now
            });
            transaction.create(platformSettlementRef, {
                orderId: jobId,
                orderReference: order.orderReference || jobId,
                deliveryFee,
                firstMilePlan,
                firstMileCost,
                firstMilePayer: firstMilePayer || null,
                firstMileCustomerPassThrough,
                finalMileSettlementBase,
                partnerId: uid,
                partnerPercentage,
                partnerEarnings,
                platformPercentage,
                platformGrossEarnings,
                platformFirstMileExpense,
                deliveryPlatformEarnings,
                marketplaceCommission,
                platformEarnings,
                firstMileSettlementStatus: firstMilePlan ? "MANUAL_SETTLEMENT_REQUIRED" : "NOT_APPLICABLE",
                status: "SETTLED",
                createdAt: now,
                updatedAt: now
            });
            const hasOtherActiveDelivery = !activeDeliverySnapshot.empty || activeMarketplaceSnapshot.docs.some(doc =>
                doc.id !== jobId && ["PARTNER_ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(String(doc.data()?.status || "").toUpperCase())
            );
            transaction.update(partnerLocationRef, {
                available: partnerLocationSnapshot.exists && partnerLocationSnapshot.data()?.online === true && !hasOtherActiveDelivery,
                assignedJobId: null,
                updatedAt: now
            });

            transaction.update(jobRef, { status: "DELIVERED", deliveredAt: now, completedBy: uid, updatedAt: now });
            transaction.update(orderRef, {
                status: "DELIVERED",
                orderStatus: "COMPLETED",
                deliveryStatus: "DELIVERED",
                fulfilmentStatus: "DELIVERED",
                deliveredAt: now,
                updatedAt: now
            });
            for (const entry of fulfilmentEntries) {
                transaction.update(entry.ref, {
                    status: "DELIVERED",
                    deliveredAt: now,
                    vendorEarningsCredited: true,
                    vendorEarningsCreditedAt: now,
                    updatedAt: now
                });
            }
            transaction.update(secretRef, { deliveryOtp: null, deliveryOtpHash: null, consumedAt: now });
            return { success: true, jobId, status: "DELIVERED" };
        });
        if (completionResult.invalidCode) {
            throw new HttpsError("permission-denied", "The delivery verification code is incorrect.");
        }
        return completionResult;
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace delivery completion failed:", error);
        throw new HttpsError("internal", "Unable to complete this Marketplace delivery.");
    }
});


exports.saveMarketplaceProduct = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    const uid = request.auth.uid;
    const data = request.data || {};
    const [userSnapshot, vendorSnapshot] = await Promise.all([
        db.collection("users").doc(uid).get(),
        db.collection("vendors").doc(uid).get()
    ]);
    const user = userSnapshot.data() || {};
    const vendor = vendorSnapshot.data() || {};
    if (String(user.role || "").toUpperCase() !== "VENDOR" || user.partnerAgreementAccepted !== true || String(user.agreementRole || "").toUpperCase() !== "VENDOR") {
        throw new HttpsError("permission-denied", "An accepted vendor partner agreement is required.");
    }
    if (!vendorSnapshot.exists || String(vendor.status || "").toUpperCase() !== "APPROVED") {
        throw new HttpsError("failed-precondition", "Your vendor account must be approved before managing products.");
    }

    const name = cleanText(data.name, "Product name", 120);
    const category = cleanText(data.category, "Product category", 80);
    const description = cleanText(data.description, "Product description", 2000);
    const vendorPrice = Number(data.vendorPrice);
    const stockQuantity = Number(data.stockQuantity);
    const packageFields = ["packageWeightKg", "packageLengthCm", "packageWidthCm", "packageHeightCm"];
    const packageValues = packageFields.map(field => data[field] === undefined || data[field] === null || String(data[field]).trim() === "" ? null : Number(data[field]));
    const hasAnyPackageValue = packageValues.some(value => value !== null);
    if (hasAnyPackageValue && packageValues.some(value => value === null || !Number.isFinite(value) || value <= 0)) {
        throw new HttpsError("invalid-argument", "Enter all four positive package measurements, or leave all four blank.");
    }
    if (!Number.isFinite(vendorPrice) || vendorPrice <= 0 || vendorPrice > 1000000000) {
        throw new HttpsError("invalid-argument", "Enter a valid vendor price greater than zero.");
    }
    if (!Number.isInteger(stockQuantity) || stockQuantity < 0 || stockQuantity > 10000000) {
        throw new HttpsError("invalid-argument", "Stock quantity must be a non-negative whole number.");
    }
    const variantsInput = Array.isArray(data.variants) ? data.variants : [];
    if (variantsInput.length > 30) {
        throw new HttpsError("invalid-argument", "A product can have at most 30 variants.");
    }
    const variants = variantsInput.map((value, index) => cleanText(value, "Variant " + (index + 1), 60));
    const imageUrl = cleanText(data.imageUrl || "", "Product image URL", 1000, false);
    if (imageUrl) {
        let parsedImageUrl;
        try { parsedImageUrl = new URL(imageUrl); } catch (error) {
            throw new HttpsError("invalid-argument", "Enter a valid product image URL.");
        }
        if (parsedImageUrl.protocol !== "https:") {
            throw new HttpsError("invalid-argument", "Product image URLs must use HTTPS.");
        }
    }

    const productId = cleanText(data.productId || "", "Product ID", 150, false);
    if (productId && !/^[A-Za-z0-9_-]{1,150}$/.test(productId)) {
        throw new HttpsError("invalid-argument", "The product ID is invalid.");
    }
    const productRef = productId ? db.collection("products").doc(productId) : db.collection("products").doc();
    const requestedStatus = String(data.status || "PENDING").toUpperCase();
    if (!["PENDING", "INACTIVE"].includes(requestedStatus)) {
        throw new HttpsError("invalid-argument", "Vendors cannot approve or publish products directly.");
    }
    const platformFee = money(vendorPrice * PLATFORM_FEE_RATE);
    const customerPrice = money(vendorPrice + platformFee);

    try {
        return await db.runTransaction(async transaction => {
            let existing = null;
            if (productId) {
                const productSnapshot = await transaction.get(productRef);
                if (!productSnapshot.exists) {
                    throw new HttpsError("not-found", "Product not found.");
                }
                existing = productSnapshot.data() || {};
                if (existing.vendorId !== uid) {
                    throw new HttpsError("permission-denied", "You can edit only products belonging to your store.");
                }
            }
            const now = admin.firestore.FieldValue.serverTimestamp();
            const productData = {
                name,
                category,
                description,
                vendorId: uid,
                vendorPrice: money(vendorPrice),
                platformFeeRate: 5,
                platformFee,
                customerPrice,
                stockQuantity,
                packageWeightKg: packageValues[0],
                packageLengthCm: packageValues[1],
                packageWidthCm: packageValues[2],
                packageHeightCm: packageValues[3],
                variants,
                imageUrl,
                status: requestedStatus === "INACTIVE" ? "INACTIVE" : "PENDING",
                updatedAt: now
            };
            if (existing) {
                transaction.update(productRef, productData);
            } else {
                productData.createdAt = now;
                transaction.create(productRef, productData);
            }
            return { success: true, productId: productRef.id, status: productData.status, vendorPrice: productData.vendorPrice, platformFee, customerPrice };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace product save failed:", error);
        throw new HttpsError("internal", "Unable to save this Marketplace product.");
    }
});


exports.deactivateMarketplaceProduct = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    const uid = request.auth.uid;
    const [userSnapshot, vendorSnapshot] = await Promise.all([
        db.collection("users").doc(uid).get(),
        db.collection("vendors").doc(uid).get()
    ]);
    const user = userSnapshot.data() || {};
    const vendor = vendorSnapshot.data() || {};
    if (String(user.role || "").toUpperCase() !== "VENDOR" || user.partnerAgreementAccepted !== true || String(user.agreementRole || "").toUpperCase() !== "VENDOR" || !vendorSnapshot.exists || String(vendor.status || "").toUpperCase() !== "APPROVED") {
        throw new HttpsError("permission-denied", "An approved vendor account is required.");
    }
    const productId = cleanText(request.data?.productId, "Product ID", 150);
    if (!/^[A-Za-z0-9_-]{1,150}$/.test(productId)) {
        throw new HttpsError("invalid-argument", "The product ID is invalid.");
    }
    const productRef = db.collection("products").doc(productId);
    try {
        return await db.runTransaction(async transaction => {
            const productSnapshot = await transaction.get(productRef);
            if (!productSnapshot.exists) {
                throw new HttpsError("not-found", "Product not found.");
            }
            const product = productSnapshot.data() || {};
            if (product.vendorId !== uid) {
                throw new HttpsError("permission-denied", "You can deactivate only your own products.");
            }
            transaction.update(productRef, {
                status: "INACTIVE",
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
            return { success: true, productId, status: "INACTIVE" };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace product deactivation failed:", error);
        throw new HttpsError("internal", "Unable to deactivate this product.");
    }
});


exports.approveMarketplaceProduct = onCall(async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    await requireMarketplaceAdmin(request.auth.uid);
    const productId = cleanText(request.data?.productId, "Product ID", 150);
    const productRef = db.collection("products").doc(productId);
    try {
        return await db.runTransaction(async transaction => {
            const productSnapshot = await transaction.get(productRef);
            if (!productSnapshot.exists) {
                throw new HttpsError("not-found", "Marketplace product not found.");
            }
            const product = productSnapshot.data() || {};
            const vendorId = cleanText(product.vendorId, "Product vendor", 150);
            const vendorRef = db.collection("vendors").doc(vendorId);
            const vendorSnapshot = await transaction.get(vendorRef);
            const vendor = vendorSnapshot.exists ? vendorSnapshot.data() || {} : {};
            const pickup = vendor.pickupLocation || {};
            if (!vendorSnapshot.exists || String(vendor.status || "").toUpperCase() !== "APPROVED") {
                throw new HttpsError("failed-precondition", "The vendor account must be approved before its products can be published.");
            }
            if (vendor.pickupLocationStatus !== "VERIFIED" || !pickup.addressLine || !Number.isFinite(Number(pickup.latitude)) || !Number.isFinite(Number(pickup.longitude))) {
                throw new HttpsError("failed-precondition", "The vendor must save a valid private pickup location before products can be published.");
            }
            const vendorPrice = Number(product.vendorPrice ?? product.price);
            if (!Number.isFinite(vendorPrice) || vendorPrice <= 0) {
                throw new HttpsError("failed-precondition", "This product has an invalid vendor price.");
            }
            const platformFee = money(vendorPrice * PLATFORM_FEE_RATE);
            const customerPrice = money(vendorPrice + platformFee);
            const now = admin.firestore.FieldValue.serverTimestamp();
            transaction.update(productRef, {
                status: "APPROVED",
                platformFeeRate: 5,
                platformFeePercent: 5,
                platformFee,
                customerPrice,
                approvedBy: request.auth.uid,
                approvedAt: now,
                updatedAt: now
            });
            return { success: true, productId, status: "APPROVED", vendorPrice, platformFee, customerPrice };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace product approval failed:", error);
        throw new HttpsError("internal", "Unable to approve this product.");
    }
});


exports.updateMarketplaceVendorStatus = onCall(async request => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
    await requireMarketplaceAdmin(request.auth.uid);
    const vendorId = cleanText(request.data?.vendorId, "Vendor ID", 150);
    const status = String(request.data?.status || "").toUpperCase();
    if (!["APPROVED", "SUSPENDED", "REJECTED"].includes(status)) {
        throw new HttpsError("invalid-argument", "Choose APPROVED, SUSPENDED, or REJECTED.");
    }
    const vendorRef = db.collection("vendors").doc(vendorId);
    try {
        await db.runTransaction(async transaction => {
            const vendorSnapshot = await transaction.get(vendorRef);
            if (!vendorSnapshot.exists) throw new HttpsError("not-found", "Vendor account not found.");
            const productsSnapshot = status === "APPROVED"
                ? null
                : await transaction.get(db.collection("products").where("vendorId", "==", vendorId).where("status", "==", "APPROVED"));
            const now = admin.firestore.FieldValue.serverTimestamp();
            transaction.update(vendorRef, {
                status,
                applicationStatus: status,
                statusUpdatedBy: request.auth.uid,
                statusUpdatedAt: now,
                reviewedBy: request.auth.uid,
                reviewedAt: now,
                ...(status === "APPROVED" ? { approvedAt: now } : {}),
                ...(status === "REJECTED" ? { rejectedAt: now } : {}),
                updatedAt: now
            });
            if (productsSnapshot) {
                for (const productDoc of productsSnapshot.docs) {
                    transaction.update(productDoc.ref, {
                        status: "INACTIVE",
                        vendorStatusChangeReason: "Vendor account " + status.toLowerCase(),
                        vendorStatusChangedAt: now,
                        updatedAt: now
                    });
                }
            }
        });
        return { success: true, vendorId, status };
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace vendor moderation failed:", error);
        throw new HttpsError("internal", "Unable to update the vendor account.");
    }
});

exports.rejectMarketplaceProduct = onCall(async request => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
    await requireMarketplaceAdmin(request.auth.uid);
    const productId = cleanText(request.data?.productId, "Product ID", 150);
    const reason = cleanText(request.data?.reason || "", "Rejection reason", 500, false);
    const productRef = db.collection("products").doc(productId);
    await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(productRef);
        if (!snapshot.exists) throw new HttpsError("not-found", "Marketplace product not found.");
        const product = snapshot.data() || {};
        if (String(product.status || "").toUpperCase() === "APPROVED") {
            throw new HttpsError("failed-precondition", "Deactivate an approved product instead of rejecting its application.");
        }
        transaction.update(productRef, {
            status: "REJECTED",
            rejectionReason: reason,
            rejectedBy: request.auth.uid,
            rejectedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
    });
    return { success: true, productId, status: "REJECTED" };
});


exports.deactivateMarketplaceProductAdmin = onCall(async request => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
    await requireMarketplaceAdmin(request.auth.uid);
    const productId = cleanText(request.data?.productId, "Product ID", 150);
    const reason = cleanText(request.data?.reason || "", "Deactivation reason", 500, false);
    const productRef = db.collection("products").doc(productId);
    await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(productRef);
        if (!snapshot.exists) throw new HttpsError("not-found", "Marketplace product not found.");
        transaction.update(productRef, {
            status: "INACTIVE",
            adminDeactivationReason: reason,
            deactivatedBy: request.auth.uid,
            deactivatedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
    });
    return { success: true, productId, status: "INACTIVE" };
});


exports.submitMarketplaceVendorApplication = onCall(async request => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in before applying.");
    const uid = request.auth.uid;
    const userRef = db.collection("users").doc(uid);
    const vendorRef = db.collection("vendors").doc(uid);
    const [userSnapshot, vendorSnapshot] = await Promise.all([userRef.get(), vendorRef.get()]);
    const user = userSnapshot.data() || {};
    if (String(user.role || "").toUpperCase() !== "VENDOR" || user.partnerAgreementAccepted !== true || String(user.agreementRole || "").toUpperCase() !== "VENDOR") {
        throw new HttpsError("permission-denied", "A registered Vendor account with an accepted Vendor agreement is required.");
    }
    const existing = vendorSnapshot.exists ? vendorSnapshot.data() || {} : {};
    if (["APPROVED", "SUSPENDED"].includes(String(existing.status || "").toUpperCase())) {
        throw new HttpsError("failed-precondition", "Your vendor account already has an active or suspended application. Contact Dreypella support.");
    }

    const data = request.data || {};
    const businessName = cleanText(data.businessName, "Business/store name", 150);
    const category = cleanText(data.category, "Business category", 80);
    const description = cleanText(data.description, "Business description", 1500);
    const phone = cleanText(data.phone || user.phone || "", "Business phone number", 30);
    const email = cleanText(data.email || user.email || request.auth.token?.email || "", "Business email", 254).toLowerCase();
    const addressLine = cleanText(data.addressLine, "Business address", 250);
    const city = cleanText(data.city, "City", 100);
    const state = cleanText(data.state, "State", 100);
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) throw new HttpsError("invalid-argument", "Enter a valid business email address.");

    const now = admin.firestore.FieldValue.serverTimestamp();
    const application = {
        userId: uid,
        businessName,
        storeName: businessName,
        ownerName: cleanText(user.name || user.fullName || "", "Account holder name", 120),
        category,
        businessType: category,
        description,
        phone,
        email,
        businessAddress: { addressLine, city, state, country: cleanText(data.country || "Nigeria", "Country", 100) },
        status: "PENDING",
        applicationStatus: "PENDING",
        applicationSubmittedAt: now,
        updatedAt: now
    };
    if (vendorSnapshot.exists) {
        await vendorRef.update(application);
    } else {
        await vendorRef.create({ ...application, createdAt: now });
    }
    return { success: true, status: "PENDING", message: "Your vendor application has been submitted for administrator review." };
});


exports.refundMarketplaceOrderToWallet = onCall(async request => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
    await requireMarketplaceAdmin(request.auth.uid);
    const orderId = cleanText(request.data?.orderId, "Order ID", 150);
    const reason = cleanText(request.data?.reason, "Refund reason", 500);
    const orderRef = db.collection("marketplaceOrders").doc(orderId);
    const jobRef = db.collection("marketplaceDeliveryJobs").doc(orderId);
    const refundRef = db.collection("marketplaceRefunds").doc(orderId);
    const walletTransactionRef = db.collection("walletTransactions").doc("MP-REFUND-" + orderId);

    try {
        return await db.runTransaction(async transaction => {
            const [orderSnapshot, jobSnapshot, refundSnapshot, walletTransactionSnapshot] = await Promise.all([
                transaction.get(orderRef),
                transaction.get(jobRef),
                transaction.get(refundRef),
                transaction.get(walletTransactionRef)
            ]);
            if (!orderSnapshot.exists) throw new HttpsError("not-found", "Marketplace order not found.");
            const order = orderSnapshot.data() || {};
            if (refundSnapshot.exists || walletTransactionSnapshot.exists || order.paymentStatus === "REFUNDED") {
                return { success: true, alreadyRefunded: true, orderId };
            }
            if (order.paymentStatus !== "PAID" || String(order.paymentMethod || "").toUpperCase() !== "WALLET") {
                throw new HttpsError("failed-precondition", "Only paid Marketplace orders funded from the Dreypella wallet can be refunded through this workflow.");
            }
            const job = jobSnapshot.exists ? jobSnapshot.data() || {} : {};
            if (["PICKED_UP", "COLLECTING", "IN_TRANSIT", "DELIVERED", "COMPLETED"].includes(String(job.status || order.deliveryStatus || "").toUpperCase()) || (String(job.fulfilmentMethod || "").toUpperCase() === "HUB" && job.hubIntakeStatus === "CONFIRMED")) {
                throw new HttpsError("failed-precondition", "This order has entered physical fulfilment or hub intake. Complete the return/reconciliation process before refunding it.");
            }
            const amount = money(Number(order.paidAmount || order.total || 0));
            if (amount <= 0) throw new HttpsError("failed-precondition", "The original paid amount is invalid.");
            const customerId = String(order.customerId || "");
            if (!customerId) throw new HttpsError("failed-precondition", "Marketplace customer reference is missing.");
            const walletRef = db.collection("wallets").doc(customerId);
            const secretRef = db.collection("marketplaceDeliveryJobSecrets").doc(orderId);
            const fulfilmentsRef = orderRef.collection("vendorFulfilments");
            const [walletSnapshot, secretSnapshot, fulfilmentsSnapshot] = await Promise.all([
                transaction.get(walletRef),
                transaction.get(secretRef),
                transaction.get(fulfilmentsRef)
            ]);
            if (!walletSnapshot.exists) throw new HttpsError("failed-precondition", "Customer wallet not found.");
            const wallet = walletSnapshot.data() || {};
            const currentBalance = money(Number(wallet.availableBalance || 0));
            const newBalance = money(currentBalance + amount);
            const items = Array.isArray(order.items) ? order.items : [];
            const shouldRestore = order.stockReserved === true && !order.stockRestoredAt;
            const productRefs = shouldRestore ? items.map(item => db.collection("products").doc(String(item.productId || ""))) : [];
            const productSnapshots = shouldRestore ? await Promise.all(productRefs.map(ref => transaction.get(ref))) : [];
            let partnerLocationRef = null;
            let partnerLocationSnapshot = null;
            let activeDeliverySnapshot = null;
            let activeMarketplaceSnapshot = null;
            if (job.assignedPartnerId && job.status === "PARTNER_ASSIGNED") {
                partnerLocationRef = db.collection("partnerLocations").doc(String(job.assignedPartnerId));
                [partnerLocationSnapshot, activeDeliverySnapshot, activeMarketplaceSnapshot] = await Promise.all([
                    transaction.get(partnerLocationRef),
                    transaction.get(db.collection("deliveries").where("partnerId", "==", String(job.assignedPartnerId)).where("status", "in", ["PARTNER_ASSIGNED", "PICKED_UP", "IN_TRANSIT"]).limit(2)),
                    transaction.get(db.collection("marketplaceDeliveryJobs").where("assignedPartnerId", "==", String(job.assignedPartnerId)))
                ]);
            }
            const now = admin.firestore.FieldValue.serverTimestamp();

            if (shouldRestore) {
                for (let index = 0; index < productSnapshots.length; index += 1) {
                    const snapshot = productSnapshots[index];
                    if (!snapshot.exists) continue;
                    const quantity = Number(items[index]?.quantity || 0);
                    if (!Number.isInteger(quantity) || quantity <= 0) continue;
                    const product = snapshot.data() || {};
                    transaction.update(productRefs[index], {
                        stockQuantity: Number(product.stockQuantity ?? product.stock ?? 0) + quantity,
                        updatedAt: now
                    });
                }
            }
            for (const fulfilment of fulfilmentsSnapshot.docs) {
                if (["DELIVERED", "CANCELLED"].includes(String(fulfilment.data()?.status || "").toUpperCase())) continue;
                transaction.update(fulfilment.ref, {
                    status: "CANCELLED",
                    readiness: "CANCELLED",
                    cancellationReason: reason,
                    updatedAt: now
                });
            }
            transaction.update(walletRef, {
                availableBalance: newBalance,
                totalSpent: Math.max(0, money(Number(wallet.totalSpent || 0) - amount)),
                updatedAt: now
            });
            transaction.create(walletTransactionRef, {
                transactionId: walletTransactionRef.id,
                userId: customerId,
                walletId: customerId,
                type: "CREDIT",
                direction: "CREDIT",
                category: "MARKETPLACE_REFUND",
                amount,
                balanceBefore: currentBalance,
                balanceAfter: newBalance,
                reference: order.orderReference || orderId,
                description: "Refund for Marketplace order " + String(order.orderReference || orderId),
                status: "COMPLETED",
                metadata: { orderId, reason, refundedBy: request.auth.uid },
                createdAt: now
            });
            transaction.create(refundRef, {
                orderId,
                customerId,
                amount,
                paymentMethod: "WALLET",
                reason,
                refundedBy: request.auth.uid,
                status: "COMPLETED",
                createdAt: now
            });
            if (jobSnapshot.exists) {
                transaction.update(jobRef, {
                    status: "CANCELLED",
                    cancellationReason: reason,
                    cancelledAt: now,
                    updatedAt: now
                });
            }
            if (secretSnapshot.exists) transaction.delete(secretRef);
            if (partnerLocationRef && partnerLocationSnapshot?.exists) {
                const location = partnerLocationSnapshot.data() || {};
                const hasOtherActiveDelivery = !activeDeliverySnapshot.empty || activeMarketplaceSnapshot.docs.some(doc =>
                    doc.id !== orderId && ["PARTNER_ASSIGNED", "PICKED_UP", "IN_TRANSIT"].includes(String(doc.data()?.status || "").toUpperCase())
                );
                transaction.update(partnerLocationRef, {
                    available: location.online === true && !hasOtherActiveDelivery,
                    assignedJobId: null,
                    updatedAt: now
                });
            }
            transaction.update(orderRef, {
                status: "REFUNDED",
                orderStatus: "REFUNDED",
                paymentStatus: "REFUNDED",
                fulfilmentStatus: "CANCELLED",
                deliveryStatus: "CANCELLED",
                refundAmount: amount,
                refundReason: reason,
                refundedBy: request.auth.uid,
                refundedAt: now,
                stockReserved: shouldRestore ? false : order.stockReserved || false,
                stockRestoredAt: shouldRestore ? now : (order.stockRestoredAt || null),
                updatedAt: now
            });
            return { success: true, refunded: true, orderId, amount, newWalletBalance: newBalance };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace wallet refund failed:", error);
        throw new HttpsError("internal", "Unable to refund the Marketplace order.");
    }
});


exports.saveMarketplaceHub = onCall(async request => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
    await requireMarketplaceAdmin(request.auth.uid);
    const data = request.data || {};
    const hubId = data.hubId ? cleanText(data.hubId, "Hub ID", 150) : db.collection("marketplaceHubs").doc().id;
    const name = cleanText(data.name, "Hub name", 150);
    const addressLine = cleanText(data.addressLine, "Hub address", 250);
    const city = cleanText(data.city, "Hub city", 100);
    const state = cleanText(data.state, "Hub state", 100);
    const country = cleanText(data.country || "Nigeria", "Hub country", 100);
    const latitude = Number(data.latitude);
    const longitude = Number(data.longitude);
    const maxWeightKg = Number(data.maxWeightKg);
    const maxVolumeCm3 = Number(data.maxVolumeCm3);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new HttpsError("invalid-argument", "Enter valid hub coordinates.");
    }
    if (!Number.isFinite(maxWeightKg) || maxWeightKg <= 0 || !Number.isFinite(maxVolumeCm3) || maxVolumeCm3 <= 0) {
        throw new HttpsError("invalid-argument", "Hub weight and volume capacity must be greater than zero.");
    }
    const hubRef = db.collection("marketplaceHubs").doc(hubId);
    const now = admin.firestore.FieldValue.serverTimestamp();
    await hubRef.set({
        hubId,
        name,
        addressLine,
        city,
        state,
        country,
        latitude,
        longitude,
        maxWeightKg,
        maxVolumeCm3,
        contactName: cleanText(data.contactName || "", "Hub contact name", 120, false),
        contactPhone: cleanText(data.contactPhone || "", "Hub contact phone", 30, false),
        status: String(data.status || "APPROVED").toUpperCase() === "INACTIVE" ? "INACTIVE" : "APPROVED",
        updatedBy: request.auth.uid,
        updatedAt: now,
        ...(!data.hubId ? { createdAt: now, createdBy: request.auth.uid } : {})
    }, { merge: true });
    return { success: true, hubId, status: String(data.status || "APPROVED").toUpperCase() };
});

exports.confirmMarketplaceHubIntake = onCall(async request => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in first.");
    await requireMarketplaceAdmin(request.auth.uid);
    const orderId = cleanText(request.data?.orderId, "Marketplace order ID", 150);
    const intakeNotes = cleanText(request.data?.intakeNotes || "", "Hub intake notes", 1000, false);
    const jobRef = db.collection("marketplaceDeliveryJobs").doc(orderId);
    const orderRef = db.collection("marketplaceOrders").doc(orderId);
    try {
        return await db.runTransaction(async transaction => {
            const [jobSnapshot, orderSnapshot] = await Promise.all([transaction.get(jobRef), transaction.get(orderRef)]);
            if (!jobSnapshot.exists || !orderSnapshot.exists) throw new HttpsError("not-found", "Marketplace hub delivery job not found.");
            const job = jobSnapshot.data() || {};
            const order = orderSnapshot.data() || {};
            if (String(job.fulfilmentMethod || "").toUpperCase() !== "HUB" || job.status !== "AWAITING_HUB_INTAKE" || order.paymentStatus !== "PAID") {
                throw new HttpsError("failed-precondition", "This paid order is not awaiting hub intake confirmation.");
            }
            const hubRef = db.collection("marketplaceHubs").doc(String(job.hub?.hubId || ""));
            const hubSnapshot = await transaction.get(hubRef);
            if (!hubSnapshot.exists || String(hubSnapshot.data()?.status || "").toUpperCase() !== "APPROVED") {
                throw new HttpsError("failed-precondition", "The assigned hub is no longer approved.");
            }
            const hub = hubSnapshot.data() || {};
            const quotedHub = job.hub || {};
            if (String(hub.name || "") !== String(quotedHub.name || "") || String(hub.addressLine || "") !== String(quotedHub.addressLine || "") || Number(hub.latitude) !== Number(quotedHub.latitude) || Number(hub.longitude) !== Number(quotedHub.longitude)) {
                throw new HttpsError("failed-precondition", "The approved hub location has changed since this order was quoted. Contact the customer before proceeding.");
            }
            const items = Array.isArray(order.items) ? order.items : [];
            const totalWeightKg = items.reduce((sum, item) => sum + Number(item.packageWeightKg || 0) * Number(item.quantity || 0), 0);
            const totalVolumeCm3 = items.reduce((sum, item) => sum + Number(item.packageLengthCm || 0) * Number(item.packageWidthCm || 0) * Number(item.packageHeightCm || 0) * Number(item.quantity || 0), 0);
            if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0 || !Number.isFinite(totalVolumeCm3) || totalVolumeCm3 <= 0 || totalWeightKg > Number(hub.maxWeightKg) || totalVolumeCm3 > Number(hub.maxVolumeCm3)) {
                throw new HttpsError("failed-precondition", "The order no longer fits the approved hub's current capacity.");
            }
            const now = admin.firestore.FieldValue.serverTimestamp();
            transaction.update(jobRef, {
                status: "AWAITING_PARTNER_ASSIGNMENT",
                hubIntakeStatus: "CONFIRMED",
                hubIntakeNotes: intakeNotes,
                hubIntakeConfirmedBy: request.auth.uid,
                hubIntakeConfirmedAt: now,
                updatedAt: now
            });
            transaction.update(orderRef, {
                deliveryStatus: "AWAITING_PARTNER_ASSIGNMENT",
                fulfilmentStatus: "AWAITING_PARTNER_ASSIGNMENT",
                hubIntakeStatus: "CONFIRMED",
                updatedAt: now
            });
            return { success: true, orderId, status: "AWAITING_PARTNER_ASSIGNMENT" };
        });
    } catch (error) {
        if (error instanceof HttpsError) throw error;
        console.error("Marketplace hub intake confirmation failed:", error);
        throw new HttpsError("internal", "Unable to confirm hub intake.");
    }
});
