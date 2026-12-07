const admin = require("firebase-admin");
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

    if (paymentMethod !== "WALLET") {
        throw new HttpsError(
            "failed-precondition",
            "Marketplace Paystack checkout is not connected yet. Select Wallet payment to place this order."
        );
    }

    if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > MAX_ITEMS) {
        throw new HttpsError("invalid-argument", "Your cart is empty or contains too many different products.");
    }

    const quantities = new Map();
    for (const entry of data.items) {
        const productId = String(entry && entry.productId || "").trim();
        const quantity = Number(entry && entry.quantity);
        if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY_PER_ITEM) {
            throw new HttpsError("invalid-argument", "One or more cart items are invalid.");
        }
        quantities.set(productId, (quantities.get(productId) || 0) + quantity);
    }

    if (quantities.size > MAX_ITEMS || Array.from(quantities.values()).some(qty => qty > MAX_QUANTITY_PER_ITEM)) {
        throw new HttpsError("invalid-argument", "Please reduce the quantity of one or more products.");
    }

    const orderRef = db.collection("marketplaceOrders").doc();
    const orderReference = `DRM-${Date.now().toString().slice(-8)}-${orderRef.id.slice(0, 6).toUpperCase()}`;
    const productRefs = Array.from(quantities.keys()).map(id => db.collection("products").doc(id));

    const order = await db.runTransaction(async transaction => {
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
            return {
                id: snapshot.id,
                product,
                vendorPrice,
                stock
            };
        });

        const vendorIds = new Set(products.map(item => String(item.product.vendorId)));
        if (vendorIds.size !== 1) {
            throw new HttpsError(
                "failed-precondition",
                "Please place separate orders for products from different vendors."
            );
        }

        const vendorId = products[0].product.vendorId;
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
        // Delivery pricing is deliberately server-owned. Until the delivery
        // quote service is connected, no untrusted browser-supplied fee is charged.
        const deliveryFee = 0;
        const total = Math.round((subtotal + platformFee + deliveryFee) * 100) / 100;

        const vendorSnapshot = await transaction.get(db.collection("vendors").doc(vendorId));
        const vendor = vendorSnapshot.exists ? vendorSnapshot.data() : {};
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
        return orderData;
    });

    return {
        success: true,
        orderId: orderRef.id,
        orderReference,
        total: order.total,
        currency: "NGN"
    };
}

module.exports = { createMarketplaceOrder };
