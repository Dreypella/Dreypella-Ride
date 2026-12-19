const admin = require("./firebase-admin-compat");
const crypto = require("crypto");
const { HttpsError } = require("firebase-functions/v2/https");

const db = admin.firestore();
const PLATFORM_FEE_RATE = 0.05;
const MAX_ITEMS = 25;
const MAX_QUANTITY_PER_ITEM = 20;

function requireUser(context) {
    if (!context || !context.auth || !context.auth.uid) {
        throw new HttpsError("unauthenticated", "Please sign in before placing an order.");
    }
    return context.auth.uid;
}

function requiredText(value, field, maxLength) {
    const result = String(value || "").trim();
    if (!result || result.length > maxLength) {
        throw new HttpsError("invalid-argument", `Please provide a valid ${field}.`);
    }
    return result;
}

function isAdminProfile(userSnapshot) {
    const role = userSnapshot.exists
        ? String(userSnapshot.data().role || "").toUpperCase()
        : "";
    return role === "ADMIN" || role === "SUPER_ADMIN";
}

async function createMarketplaceOrder(data, context) {
    const uid = requireUser(context);
    const customerName = requiredText(data.customerName, "customer name", 120);
    const customerPhone = requiredText(data.customerPhone, "phone number", 40);
    const customerEmail = requiredText(data.customerEmail, "email address", 254);
    const address = data.deliveryAddress || {};
    const deliveryAddress = {
        address: requiredText(address.address, "delivery address", 300),
        city: requiredText(address.city, "delivery city", 100),
        state: requiredText(address.state, "delivery state", 100)
    };
    const customerNote = String(data.customerNote || "").trim().slice(0, 1000);
    const paymentMethod = String(data.paymentMethod || "").toUpperCase();
    const checkoutRequestId = requiredText(data.checkoutRequestId, "checkout request reference", 100);

    if (paymentMethod !== "WALLET") {
        throw new HttpsError(
            "failed-precondition",
            "Paystack checkout is not available yet. Please select Dreypella Wallet."
        );
    }

    if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > MAX_ITEMS) {
        throw new HttpsError("invalid-argument", "Your cart is empty or contains too many different products.");
    }

    const quantities = new Map();
    for (const entry of data.items) {
        const productId = String(entry && entry.productId || "").trim();
        const quantity = Number(entry && entry.quantity);
        if (!productId || productId.includes("/") || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY_PER_ITEM) {
            throw new HttpsError("invalid-argument", "One or more cart items are invalid.");
        }
        quantities.set(productId, (quantities.get(productId) || 0) + quantity);
    }

    if (quantities.size > MAX_ITEMS || Array.from(quantities.values()).some(qty => qty > MAX_QUANTITY_PER_ITEM)) {
        throw new HttpsError("invalid-argument", "Please reduce the quantity of one or more products.");
    }

    const requestRef = db.collection("marketplaceOrderRequests")
        .doc(`${uid}_${checkoutRequestId.replace(/[^a-zA-Z0-9_-]/g, "_")}`);
    const orderRef = db.collection("marketplaceOrders").doc();
    const orderReference = `DRM-${Date.now().toString().slice(-8)}-${orderRef.id.slice(0, 6).toUpperCase()}`;
    const productRefs = Array.from(quantities.keys()).map(id => db.collection("products").doc(id));

    const result = await db.runTransaction(async transaction => {
        const priorRequest = await transaction.get(requestRef);
        if (priorRequest.exists) {
            const priorOrderId = String(priorRequest.data().orderId || "");
            if (!priorOrderId) {
                throw new HttpsError("aborted", "Your previous checkout is being processed. Please try again.");
            }
            const priorOrder = await transaction.get(db.collection("marketplaceOrders").doc(priorOrderId));
            if (!priorOrder.exists || priorOrder.data().customerId !== uid) {
                throw new HttpsError("failed-precondition", "The previous checkout could not be recovered. Please contact support.");
            }
            const existing = priorOrder.data();
            return {
                orderId: priorOrder.id,
                orderReference: existing.orderReference,
                total: Number(existing.total),
                paymentStatus: existing.paymentStatus,
                status: existing.status
            };
        }

        const productSnapshots = [];
        for (const productRef of productRefs) {
            productSnapshots.push(await transaction.get(productRef));
        }

        const products = productSnapshots.map(snapshot => {
            if (!snapshot.exists) {
                throw new HttpsError("not-found", "A product in your cart is no longer available.");
            }
            const product = snapshot.data();
            const vendorPrice = Number(product.vendorPrice ?? product.price);
            const stock = Number(product.stockQuantity ?? product.stock ?? 0);
            if (
                product.status !== "APPROVED" ||
                !product.vendorId ||
                !Number.isFinite(vendorPrice) ||
                vendorPrice <= 0 ||
                !Number.isInteger(stock) ||
                stock < 0
            ) {
                throw new HttpsError("failed-precondition", "A product in your cart is unavailable.");
            }
            return { id: snapshot.id, product, vendorPrice, stock };
        });

        const vendorIds = new Set(products.map(item => String(item.product.vendorId)));
        if (vendorIds.size !== 1) {
            throw new HttpsError(
                "failed-precondition",
                "Please place separate orders for products from different vendors."
            );
        }

        const vendorId = products[0].product.vendorId;
        const vendorRef = db.collection("vendors").doc(vendorId);
        const vendorSnapshot = await transaction.get(vendorRef);
        if (!vendorSnapshot.exists || !["APPROVED", "ACTIVE"].includes(String(vendorSnapshot.data().status || "").toUpperCase())) {
            throw new HttpsError("failed-precondition", "This vendor is not currently approved to receive orders.");
        }
        const vendor = vendorSnapshot.data();

        const items = products.map(({ id, product, vendorPrice, stock }) => {
            const quantity = quantities.get(id);
            if (stock < quantity) {
                throw new HttpsError(
                    "failed-precondition",
                    `${product.name || "A product"} does not have enough stock for that quantity.`
                );
            }
            const unitFee = Math.round(vendorPrice * PLATFORM_FEE_RATE * 100) / 100;
            const customerPrice = vendorPrice + unitFee;
            return {
                productId: id,
                name: String(product.name || product.productName || "Marketplace Product"),
                category: String(product.category || "Marketplace"),
                imageUrl: String(product.imageUrl || ""),
                quantity,
                vendorPrice,
                platformFee: unitFee * quantity,
                customerPrice,
                price: customerPrice,
                total: customerPrice * quantity
            };
        });

        const subtotal = items.reduce((sum, item) => sum + item.vendorPrice * item.quantity, 0);
        const platformFee = items.reduce((sum, item) => sum + item.platformFee, 0);
        // Until the delivery quote service is connected, no browser-supplied
        // delivery amount is accepted or charged.
        const deliveryFee = 0;
        const total = Math.round((subtotal + platformFee + deliveryFee) * 100) / 100;
        const orderData = {
            orderReference,
            customerId: uid,
            customerName,
            customerPhone,
            customerEmail,
            vendorId,
            vendorName: String(vendor.businessName || vendor.storeName || vendor.name || products[0].product.vendorName || "Marketplace Vendor"),
            vendorCategory: String(vendor.category || products[0].product.category || "Marketplace"),
            items,
            subtotal,
            platformFeeRate: PLATFORM_FEE_RATE,
            platformFee,
            deliveryFee,
            deliveryFeeIncluded: false,
            deliveryFeeStatus: "QUOTE_REQUIRED",
            total,
            vendorGross: subtotal,
            dreypellaPlatformRevenue: platformFee,
            deliveryAddress,
            customerNote,
            paymentMethod,
            paymentStatus: "UNPAID",
            status: "PENDING_PAYMENT",
            orderStatus: "PENDING_PAYMENT",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        };

        transaction.create(orderRef, orderData);
        transaction.create(requestRef, {
            customerId: uid,
            orderId: orderRef.id,
            checkoutRequestId,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return {
            orderId: orderRef.id,
            orderReference,
            total,
            paymentStatus: "UNPAID",
            status: "PENDING_PAYMENT"
        };
    });

    return { success: true, ...result, currency: "NGN" };
}

async function updateMarketplaceOrderStatus(data, context) {
    const uid = requireUser(context);
    const orderId = requiredText(data.orderId, "order reference", 150);
    const requestedStatus = String(data.status || "").toUpperCase();
    const reason = String(data.reason || "").trim().slice(0, 500);
    const orderRef = db.collection("marketplaceOrders").doc(orderId);
    const userRef = db.collection("users").doc(uid);
    const refundRef = db.collection("walletTransactions").doc(`marketplace-refund-${orderId}`);

    const result = await db.runTransaction(async transaction => {
        const orderSnapshot = await transaction.get(orderRef);
        const userSnapshot = await transaction.get(userRef);
        const vendorRef = db.collection("vendors").doc(uid);
        const vendorSnapshot = await transaction.get(vendorRef);
        if (!orderSnapshot.exists) {
            throw new HttpsError("not-found", "Marketplace order not found.");
        }

        const order = orderSnapshot.data();
        const isAdmin = isAdminProfile(userSnapshot);
        const vendorRole = userSnapshot.exists
            ? String(userSnapshot.data().role || "").toUpperCase()
            : "";
        const vendorStatus = vendorSnapshot.exists
            ? String(vendorSnapshot.data().status || vendorSnapshot.data().applicationStatus || "").toUpperCase()
            : "";
        const isVendor = order.vendorId === uid &&
            vendorRole === "VENDOR" &&
            ["APPROVED", "ACTIVE"].includes(vendorStatus);
        const isCustomer = order.customerId === uid;
        if (!isAdmin && !isVendor && !isCustomer) {
            throw new HttpsError("permission-denied", "You are not allowed to update this order.");
        }
        const currentStatus = String(order.status || order.orderStatus || "").toUpperCase();
        const isCancellation = requestedStatus === "CANCELLED";
        const isPaid = order.paymentStatus === "PAID";

        if (!isCancellation && !isPaid) {
            throw new HttpsError("failed-precondition", "Only paid marketplace orders can enter fulfilment.");
        }
        if (isCancellation && !isPaid && order.paymentStatus !== "UNPAID") {
            throw new HttpsError("failed-precondition", "This order cannot be cancelled in its current payment state.");
        }
        if (currentStatus === "CANCELLED") {
            throw new HttpsError("failed-precondition", "This order has already been cancelled.");
        }
        if (currentStatus === "COMPLETED" && requestedStatus === "CANCELLED" && !isAdmin) {
            throw new HttpsError("failed-precondition", "A completed order cannot be cancelled.");
        }
        const transitions = {
            PENDING: ["ACCEPTED"],
            ACCEPTED: ["PROCESSING"],
            PROCESSING: ["READY_FOR_PICKUP"],
            READY_FOR_PICKUP: ["OUT_FOR_DELIVERY"],
            OUT_FOR_DELIVERY: ["COMPLETED"]
        };
        if (isCancellation) {
            if (!isAdmin && currentStatus !== "PENDING" && currentStatus !== "PENDING_PAYMENT") {
                throw new HttpsError("failed-precondition", "An order can only be cancelled before the vendor accepts it.");
            }
            if (!isAdmin && isVendor && !isPaid) {
                throw new HttpsError("permission-denied", "Vendors cannot cancel unpaid customer orders.");
            }
        } else if (!isAdmin && !isVendor) {
            throw new HttpsError("permission-denied", "Only the assigned vendor or an administrator can advance fulfilment.");
        } else if (!transitions[currentStatus] || !transitions[currentStatus].includes(requestedStatus)) {
            throw new HttpsError("failed-precondition", "This order status transition is not allowed.");
        }

        let earningRef = null;
        let earningSnapshot = null;
        if (requestedStatus === "COMPLETED") {
            if (!order.vendorId) {
                throw new HttpsError("failed-precondition", "The order has no vendor assigned.");
            }
            const vendorGross = Number(order.vendorGross ?? order.subtotal ?? 0);
            const platformFee = Number(order.platformFee || 0);
            if (!Number.isFinite(vendorGross) || vendorGross <= 0 ||
                !Number.isFinite(platformFee) || platformFee < 0) {
                throw new HttpsError("failed-precondition", "The order earnings could not be calculated.");
            }
            earningRef = db.collection("vendorEarnings").doc(orderId);
            earningSnapshot = await transaction.get(earningRef);
        }

        let walletRef = null;
        let walletSnapshot = null;
        let refundSnapshot = null;
        let restorationRef = null;
        let restorationSnapshot = null;
        let stockRestorations = [];
        let refundAmount = 0;
        let balanceBefore = 0;
        if (isCancellation && order.paymentStatus === "PAID") {
            restorationRef = db.collection("marketplaceInventoryRestorations").doc(orderId);
            restorationSnapshot = await transaction.get(restorationRef);
            walletRef = db.collection("wallets").doc(order.customerId);
            walletSnapshot = await transaction.get(walletRef);
            refundSnapshot = await transaction.get(refundRef);
            refundAmount = Number(order.paidAmount || order.total || 0);
            if (!walletSnapshot.exists || !Number.isFinite(refundAmount) || refundAmount <= 0) {
                throw new HttpsError("failed-precondition", "The customer refund could not be processed. Please contact support.");
            }
            balanceBefore = Number(walletSnapshot.data().availableBalance || 0);

            // Stock is deducted atomically with successful wallet payment.
            // Restore it only for paid orders, and only once per order.
            if (!restorationSnapshot.exists) {
                const items = Array.isArray(order.items) ? order.items : [];
                for (const item of items) {
                    const productId = String(item.productId || "").trim();
                    const quantity = Number(item.quantity);
                    if (!productId || !Number.isInteger(quantity) || quantity < 1) {
                        throw new HttpsError("failed-precondition", "The order inventory record is invalid. Please contact support.");
                    }
                    const productRef = db.collection("products").doc(productId);
                    const productSnapshot = await transaction.get(productRef);
                    if (!productSnapshot.exists) {
                        throw new HttpsError("failed-precondition", "A product record is missing; the refund requires administrator review.");
                    }
                    const product = productSnapshot.data();
                    const stock = Number(product.stockQuantity ?? product.stock ?? 0);
                    if (!Number.isInteger(stock) || stock < 0) {
                        throw new HttpsError("failed-precondition", "A product stock record is invalid; the refund requires administrator review.");
                    }
                    stockRestorations.push({
                        productRef,
                        stock,
                        quantity,
                        productId,
                        hasLegacyStock: Object.prototype.hasOwnProperty.call(product, "stock")
                    });
                }
            }
        }

        const now = admin.firestore.Timestamp.now();
        const update = {
            status: requestedStatus,
            orderStatus: requestedStatus,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            statusHistory: admin.firestore.FieldValue.arrayUnion({
                status: requestedStatus,
                changedBy: uid,
                changedAt: now,
                reason: reason || null
            })
        };
        if (isCancellation) {
            update.cancellationReason = reason || (isVendor ? "Rejected by vendor" : isCustomer ? "Cancelled by customer" : "Cancelled by administrator");
            update.cancelledBy = isCustomer ? "CUSTOMER" : isVendor ? "VENDOR" : "ADMIN";
            if (order.paymentStatus === "PAID") {
                update.paymentStatus = "REFUNDED";
                update.refundedAmount = refundAmount;
                update.refundedAt = admin.firestore.FieldValue.serverTimestamp();
            }
        }

        if (isCancellation && order.paymentStatus === "PAID" && !refundSnapshot.exists) {
            const balanceAfter = Math.round((balanceBefore + refundAmount) * 100) / 100;
            transaction.update(walletRef, {
                availableBalance: balanceAfter,
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
            transaction.create(refundRef, {
                transactionId: `DR-MKT-REFUND-${orderId}`,
                userId: order.customerId,
                type: "REFUND",
                paymentType: "MARKETPLACE",
                amount: refundAmount,
                direction: "CREDIT",
                status: "SUCCESS",
                orderId,
                reference: `MARKETPLACE-REFUND-${orderId}`,
                description: `Refund for cancelled marketplace order ${order.orderReference || orderId}`,
                balanceBefore,
                balanceAfter,
                createdAt: now
            });
        }

        if (isCancellation && order.paymentStatus === "PAID" && !restorationSnapshot.exists) {
            for (const entry of stockRestorations) {
                const restoredStock = entry.stock + entry.quantity;
                transaction.update(entry.productRef, {
                    stockQuantity: restoredStock,
                    ...(entry.hasLegacyStock ? { stock: restoredStock } : {}),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                });
            }
            transaction.create(restorationRef, {
                orderId,
                restoredBy: uid,
                products: stockRestorations.map(entry => ({
                    productId: entry.productId,
                    quantity: entry.quantity
                })),
                createdAt: now
            });
        }

        if (requestedStatus === "COMPLETED" && !earningSnapshot.exists) {
            const vendorGross = Number(order.vendorGross ?? order.subtotal ?? 0);
            const platformFee = Number(order.platformFee || 0);
            transaction.create(earningRef, {
                earningId: orderId,
                vendorId: order.vendorId,
                orderId,
                orderReference: order.orderReference || orderId,
                vendorGross,
                platformFee,
                currency: order.currency || "NGN",
                status: "PENDING_SETTLEMENT",
                settlementStatus: "PENDING",
                createdAt: now
            });
        }

        transaction.update(orderRef, update);
        return {
            success: true,
            status: requestedStatus,
            refunded: isCancellation && order.paymentStatus === "PAID",
            earningRecorded: requestedStatus === "COMPLETED"
        };
    });

    return result;
}


async function recordVendorSettlement(data, context) {
    const uid = requireUser(context);
    const earningId = requiredText(data.earningId, "vendor earning reference", 150);
    const bankTransferReference = requiredText(data.bankTransferReference, "bank transfer reference", 120);
    if (earningId.includes("/")) {
        throw new HttpsError("invalid-argument", "The vendor earning reference is invalid.");
    }
    const amount = Number(data.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpsError("invalid-argument", "A valid settlement amount is required.");
    }

    const userRef = db.collection("users").doc(uid);
    const earningRef = db.collection("vendorEarnings").doc(earningId);
    const settlementRef = db.collection("vendorSettlements").doc(earningId);
    const referenceKey = crypto.createHash("sha256")
        .update(bankTransferReference.toUpperCase())
        .digest("hex");
    const referenceRef = db.collection("vendorSettlementReferences").doc(referenceKey);

    return db.runTransaction(async transaction => {
        const [userSnapshot, earningSnapshot, settlementSnapshot, referenceSnapshot] = await Promise.all([
            transaction.get(userRef),
            transaction.get(earningRef),
            transaction.get(settlementRef),
            transaction.get(referenceRef)
        ]);

        if (!isAdminProfile(userSnapshot)) {
            throw new HttpsError("permission-denied", "Only administrators can record vendor settlements.");
        }
        if (!earningSnapshot.exists) {
            throw new HttpsError("not-found", "Vendor earning record was not found.");
        }

        const earning = earningSnapshot.data();
        const expectedAmount = Number(earning.vendorGross);
        const roundedAmount = Math.round(amount * 100) / 100;
        const roundedExpected = Math.round(expectedAmount * 100) / 100;

        if (!Number.isFinite(expectedAmount) || expectedAmount <= 0 || roundedAmount !== roundedExpected) {
            throw new HttpsError("failed-precondition", "The settlement amount must exactly match the vendor earning.");
        }

        if (settlementSnapshot.exists) {
            const prior = settlementSnapshot.data();
            if (
                prior.bankTransferReference === bankTransferReference &&
                Math.round(Number(prior.amount) * 100) / 100 === roundedAmount
            ) {
                return {
                    success: true,
                    alreadyProcessed: true,
                    settlementId: settlementRef.id
                };
            }
            throw new HttpsError("already-exists", "This vendor earning has already been settled.");
        }

        if (
            String(earning.settlementStatus || "").toUpperCase() !== "PENDING" ||
            String(earning.status || "").toUpperCase() !== "PENDING_SETTLEMENT"
        ) {
            throw new HttpsError("failed-precondition", "This vendor earning is not awaiting settlement.");
        }

        const now = admin.firestore.FieldValue.serverTimestamp();
        if (referenceSnapshot.exists && referenceSnapshot.data().earningId !== earningId) {
            throw new HttpsError("already-exists", "This bank transfer reference has already been used for another vendor settlement.");
        }

        transaction.create(referenceRef, {
            earningId,
            vendorId: earning.vendorId,
            bankTransferReference,
            createdAt: now
        });

        transaction.create(settlementRef, {
            settlementId: earningId,
            earningId,
            vendorId: earning.vendorId,
            orderId: earning.orderId,
            orderReference: earning.orderReference || earning.orderId,
            amount: roundedAmount,
            currency: earning.currency || "NGN",
            method: "MANUAL_BANK_TRANSFER",
            bankTransferReference,
            status: "PAID",
            settledBy: uid,
            settledAt: now,
            createdAt: now
        });

        transaction.update(earningRef, {
            status: "SETTLED",
            settlementStatus: "PAID",
            settlementReference: bankTransferReference,
            settledBy: uid,
            settledAt: now,
            updatedAt: now
        });

        return {
            success: true,
            alreadyProcessed: false,
            settlementId: settlementRef.id
        };
    });
}

module.exports = { createMarketplaceOrder, updateMarketplaceOrderStatus, recordVendorSettlement };
