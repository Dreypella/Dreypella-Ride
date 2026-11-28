const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");

const db = admin.firestore();
const PLATFORM_FEE_RATE = 0.05;
const MAX_CART_LINES = 20;
const MAX_QUANTITY_PER_ITEM = 20;

function text(value, maxLength = 300) {
    return String(value || "").trim().slice(0, maxLength);
}

function money(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function fail(code, message) {
    throw new HttpsError(code, message);
}

exports.createMarketplaceOrder = onCall(async request => {
    if (!request.auth) {
        fail("unauthenticated", "Please sign in before placing an order.");
    }

    const uid = request.auth.uid;
    const data = request.data || {};
    const requestId = text(data.requestId, 80);
    const customerName = text(data.customerName, 120);
    const customerPhone = text(data.customerPhone, 30);
    const customerEmail = text(data.customerEmail || request.auth.token.email, 160);
    const address = text(data.deliveryAddress, 300);
    const city = text(data.deliveryCity, 100);
    const state = text(data.deliveryState, 100);
    const note = text(data.customerNote, 1000);
    const paymentMethod = text(data.paymentMethod, 20).toUpperCase();
    const rawItems = Array.isArray(data.items) ? data.items : [];

    if (!/^[A-Za-z0-9_-]{12,80}$/.test(requestId)) {
        fail("invalid-argument", "A valid checkout request ID is required.");
    }
    if (!customerName || !customerPhone || !customerEmail || !address || !city || !state) {
        fail("invalid-argument", "Complete your name, phone, email and delivery address.");
    }
    if (!["WALLET", "PAYSTACK"].includes(paymentMethod)) {
        fail("invalid-argument", "Choose a supported payment method.");
    }
    if (!rawItems.length || rawItems.length > MAX_CART_LINES) {
        fail("invalid-argument", "Your cart must contain between 1 and 20 products.");
    }

    const quantities = new Map();
    for (const item of rawItems) {
        const productId = text(item && item.productId, 150);
        const quantity = Number(item && item.quantity);
        if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY_PER_ITEM) {
            fail("invalid-argument", "One or more cart items have invalid product IDs or quantities.");
        }
        quantities.set(productId, (quantities.get(productId) || 0) + quantity);
    }
    if (quantities.size > MAX_CART_LINES) {
        fail("invalid-argument", "Your cart contains too many different products.");
    }
    for (const quantity of quantities.values()) {
        if (quantity > MAX_QUANTITY_PER_ITEM) {
            fail("invalid-argument", "A product quantity exceeds the checkout limit.");
        }
    }

    const requestRef = db.collection("marketplaceOrderRequests").doc(uid + "_" + requestId);
    const orderRef = db.collection("marketplaceOrders").doc();
    const productRefs = Array.from(quantities.keys()).map(id => db.collection("products").doc(id));

    const result = await db.runTransaction(async transaction => {
        const priorRequest = await transaction.get(requestRef);
        if (priorRequest.exists) {
            const prior = priorRequest.data() || {};
            return {
                orderId: prior.orderId,
                orderReference: prior.orderReference,
                orderStatus: prior.orderStatus,
                alreadyCreated: true
            };
        }

        const productSnapshots = [];
        for (const ref of productRefs) {
            productSnapshots.push(await transaction.get(ref));
        }

        const productData = [];
        const vendorIds = new Set();
        for (let index = 0; index < productSnapshots.length; index += 1) {
            const snapshot = productSnapshots[index];
            if (!snapshot.exists) {
                fail("not-found", "A product in your cart is no longer available.");
            }
            const product = snapshot.data() || {};
            if (product.status !== "APPROVED") {
                fail("failed-precondition", "A product in your cart is not currently approved for sale.");
            }
            const vendorId = text(product.vendorId, 150);
            const vendorPrice = Number(product.vendorPrice ?? product.price);
            const stock = Number(product.stockQuantity);
            const quantity = quantities.get(snapshot.id);
            if (!vendorId || !Number.isFinite(vendorPrice) || vendorPrice <= 0) {
                fail("failed-precondition", "A product has incomplete vendor or pricing information.");
            }
            if (!Number.isInteger(stock) || stock < quantity) {
                fail("failed-precondition", "A product does not have enough stock for your requested quantity.");
            }
            vendorIds.add(vendorId);
            productData.push({
                productId: snapshot.id,
                product,
                vendorId,
                vendorPrice: money(vendorPrice),
                quantity
            });
        }

        const vendorSnapshots = [];
        for (const vendorId of vendorIds) {
            vendorSnapshots.push(await transaction.get(db.collection("vendors").doc(vendorId)));
        }
        const vendors = new Map();
        for (let index = 0; index < vendorSnapshots.length; index += 1) {
            const snapshot = vendorSnapshots[index];
            if (!snapshot.exists) {
                fail("failed-precondition", "A vendor associated with your cart is unavailable.");
            }
            vendors.set(snapshot.id, snapshot.data() || {});
        }

        let subtotal = 0;
        let platformFee = 0;
        const orderItems = productData.map(entry => {
            const vendor = vendors.get(entry.vendorId);
            const unitFee = money(entry.vendorPrice * PLATFORM_FEE_RATE);
            const lineSubtotal = money(entry.vendorPrice * entry.quantity);
            const lineFee = money(unitFee * entry.quantity);
            subtotal = money(subtotal + lineSubtotal);
            platformFee = money(platformFee + lineFee);
            return {
                productId: entry.productId,
                name: text(entry.product.name, 180) || "Marketplace Product",
                category: text(entry.product.category, 100) || "Marketplace",
                vendorId: entry.vendorId,
                vendorName: text(vendor.businessName || vendor.storeName || vendor.name, 180) || "Marketplace Vendor",
                quantity: entry.quantity,
                vendorPrice: entry.vendorPrice,
                platformFee: unitFee,
                customerPrice: money(entry.vendorPrice + unitFee),
                lineSubtotal,
                linePlatformFee: lineFee,
                packageWeightKg: Number.isFinite(Number(entry.product.packageWeightKg)) ? Number(entry.product.packageWeightKg) : null,
                packageLengthCm: Number.isFinite(Number(entry.product.packageLengthCm)) ? Number(entry.product.packageLengthCm) : null,
                packageWidthCm: Number.isFinite(Number(entry.product.packageWidthCm)) ? Number(entry.product.packageWidthCm) : null,
                packageHeightCm: Number.isFinite(Number(entry.product.packageHeightCm)) ? Number(entry.product.packageHeightCm) : null,
                requiresManualDeliveryQuote: entry.product.requiresManualDeliveryQuote === true
            };
        });

        const orderReference = "DRM-" + Date.now().toString().slice(-8) + "-" + requestId.slice(-6).toUpperCase();
        const order = {
            orderReference,
            customerId: uid,
            customerName,
            customerPhone,
            customerEmail,
            items: orderItems,
            vendorIds: Array.from(vendorIds),
            vendorId: vendorIds.size === 1 ? Array.from(vendorIds)[0] : null,
            subtotal,
            platformFeeRate: PLATFORM_FEE_RATE,
            platformFee,
            merchandiseTotal: money(subtotal + platformFee),
            deliveryFee: null,
            total: null,
            deliveryQuoteStatus: "QUOTE_REQUIRED",
            deliveryAddress: { address, city, state },
            customerNote: note,
            paymentMethod,
            paymentStatus: "UNPAID",
            orderStatus: "AWAITING_DELIVERY_QUOTE",
            fulfilmentStatus: "AWAITING_VENDOR_CONFIRMATION",
            vendorGross: subtotal,
            dreypellaPlatformRevenue: platformFee,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        };

        transaction.create(orderRef, order);
        transaction.create(requestRef, {
            customerId: uid,
            requestId,
            orderId: orderRef.id,
            orderReference,
            orderStatus: order.orderStatus,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });

        return {
            orderId: orderRef.id,
            orderReference,
            orderStatus: order.orderStatus,
            subtotal,
            platformFee,
            merchandiseTotal: order.merchandiseTotal,
            deliveryQuoteStatus: order.deliveryQuoteStatus,
            alreadyCreated: false
        };
    });

    return { success: true, ...result };
});
