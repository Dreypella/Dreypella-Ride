/*
==================================================
DREYPELLA RIDE
CUSTOMER MARKETPLACE ORDERS
==================================================
*/


const auth = firebase.auth();

const db = firebase.firestore();


let allOrders = [];

let currentFilter = "ALL";

let unsubscribeOrders = null;


/*
==================================================
ELEMENTS
==================================================
*/


const ordersList =
    document.getElementById(
        "ordersList"
    );


const orderMessage =
    document.getElementById(
        "orderMessage"
    );


const orderModal =
    document.getElementById(
        "orderModal"
    );


const orderDetails =
    document.getElementById(
        "orderDetails"
    );


const closeModal =
    document.getElementById(
        "closeModal"
    );


/*
==================================================
AUTHENTICATION
==================================================
*/


auth.onAuthStateChanged(
    function(user) {

        if (!user) {

            showError(
                "Please login to view your orders."
            );

            setTimeout(
                function() {

                    window.location.href =
                        "login.html";

                },
                1200
            );

            return;

        }


        startOrderListener(
            user.uid
        );

    }
);


/*
==================================================
REAL-TIME ORDERS
==================================================
*/


function startOrderListener(
    userId
) {

    if (
        unsubscribeOrders
    ) {

        unsubscribeOrders();

    }


    unsubscribeOrders =
        db
            .collection(
                "marketplaceOrders"
            )

            .where(
                "customerId",
                "==",
                userId
            )

            .onSnapshot(

                function(snapshot) {

                    allOrders = [];


                    snapshot.forEach(
                        function(doc) {

                            allOrders.push({

                                id:
                                    doc.id,

                                ...doc.data()

                            });

                        }
                    );


                    sortOrders();


                    renderOrders();

                },

                function(error) {

                    console.error(
                        "Order listener error:",
                        error
                    );


                    showError(
                        "Unable to load your orders."
                    );

                }

            );

}


/*
==================================================
SORT ORDERS
==================================================
*/


function sortOrders() {

    allOrders.sort(
        function(a, b) {

            const dateA =
                getTimestampValue(
                    a.createdAt
                );


            const dateB =
                getTimestampValue(
                    b.createdAt
                );


            return dateB - dateA;

        }
    );

}


/*
==================================================
FILTER BUTTONS
==================================================
*/


document
    .querySelectorAll(
        ".filter-btn"
    )
    .forEach(
        function(button) {

            button.addEventListener(
                "click",
                function() {

                    document
                        .querySelectorAll(
                            ".filter-btn"
                        )
                        .forEach(
                            function(btn) {

                                btn.classList.remove(
                                    "active"
                                );

                            }
                        );


                    button.classList.add(
                        "active"
                    );


                    currentFilter =
                        button.dataset.status;


                    renderOrders();

                }
            );

        }
    );


/*
==================================================
RENDER ORDERS
==================================================
*/


function renderOrders() {

    ordersList.innerHTML = "";


    let orders =
        allOrders;


    if (
        currentFilter !==
        "ALL"
    ) {

        orders =
            allOrders.filter(
                function(order) {

                    return normalizeStatus(
                        order.status
                    ) ===
                    currentFilter;

                }
            );

    }


    if (
        orders.length === 0
    ) {

        ordersList.innerHTML = `

            <div class="empty-state">

                <h3>
                    No orders found
                </h3>

                <p>
                    You have no marketplace orders
                    in this category yet.
                </p>

                <a
                    href="marketplace.html"
                    class="shop-button"
                >
                    SHOP MARKETPLACE
                </a>

            </div>

        `;

        return;

    }


    orders.forEach(
        function(order) {

            ordersList.appendChild(
                createOrderCard(
                    order
                )
            );

        }
    );

}


/*
==================================================
CREATE ORDER CARD
==================================================
*/


function createOrderCard(
    order
) {

    const card =
        document.createElement(
            "article"
        );


    card.className =
        "order-card";


    const status =
        normalizeStatus(
            order.status
        );


    const items =
        Array.isArray(
            order.items
        )
            ? order.items
            : [];


    const vendorName =
        order.vendorName ||
        order.vendor?.name ||
        "Dreypella Marketplace Vendor";


    const total =
        getOrderTotal(
            order
        );


    const itemsHTML =
        items
            .slice(
                0,
                3
            )
            .map(
                function(item) {

                    const name =
                        item.name ||
                        item.productName ||
                        "Product";


                    const quantity =
                        Number(
                            item.quantity ||
                            1
                        );


                    const price =
                        Number(
                            item.price ||
                            item.customerPrice ||
                            0
                        );


                    return `

                        <div class="order-item">

                            <div>

                                <div class="item-name">
                                    ${escapeHTML(name)}
                                </div>

                                <div class="item-quantity">
                                    Qty: ${quantity}
                                </div>

                            </div>

                            <div class="item-price">
                                ₦${formatMoney(
                                    price * quantity
                                )}
                            </div>

                        </div>

                    `;

                }
            )
            .join("");


    const remaining =
        Math.max(
            0,
            items.length - 3
        );


    card.innerHTML = `

        <div class="order-top">

            <div>

                <div class="order-number">
                    ${escapeHTML(
                        order.orderNumber ||
                        order.orderReference ||
                        order.id
                    )}
                </div>

                <div class="order-date">
                    ${formatDate(
                        order.createdAt
                    )}
                </div>

            </div>


            <span
                class="status ${statusClass(status)}"
            >
                ${formatStatus(status)}
            </span>

        </div>


        <div class="order-vendor">

            Vendor:
            <strong>
                ${escapeHTML(vendorName)}
            </strong>

        </div>

        ${order.deliveryStatus ? `<div class="order-vendor">Delivery: <strong>${escapeHTML(String(order.deliveryStatus).replace(/_/g, " "))}</strong></div>` : ""}


        <div class="order-items">

            ${
                itemsHTML ||
                `
                    <div class="item-name">
                        Order items
                    </div>
                `
            }

            ${
                remaining > 0
                    ? `
                        <div class="item-quantity">
                            + ${remaining} more item(s)
                        </div>
                    `
                    : ""
            }

        </div>


        <div class="order-summary">

            <div class="order-total">

                <span>
                    CUSTOMER TOTAL
                </span>

                <strong>
                    ${total === null ? "Awaiting quote" : "₦" + formatMoney(total)}
                </strong>

            </div>


            ${order.deliveryQuoteStatus === "PENDING_CUSTOMER_ACCEPTANCE" ? `
                <button class="view-order accept-quote" type="button">
                    REVIEW &amp; ACCEPT QUOTE
                </button>
            ` : ""}

            ${order.orderStatus === "AWAITING_PAYMENT" && order.paymentStatus !== "PAID" ? `
                <button class="view-order pay-marketplace" type="button">
                    PAY WITH WALLET
                </button>
                <a class="view-order fund-wallet-link" href="customer-wallet.html">FUND WALLET WITH PAYSTACK</a>
            ` : ""}

            ${String(order.deliveryStatus || "").toUpperCase() === "IN_TRANSIT" ? `
                <button class="view-order show-delivery-code" type="button">
                    SHOW DELIVERY CODE
                </button>
            ` : ""}

            <button
                class="view-order"
                type="button"
            >
                VIEW ORDER
            </button>

        </div>

    `;


    card.querySelector(".view-order:not(.accept-quote):not(.pay-marketplace):not(.show-delivery-code)")
        .addEventListener("click", function() {
            openOrderDetails(order);
        });

    const acceptQuoteButton = card.querySelector(".accept-quote");
    if (acceptQuoteButton) {
        acceptQuoteButton.addEventListener("click", function() {
            acceptMarketplaceQuote(order, acceptQuoteButton);
        });
    }

    const payButton = card.querySelector(".pay-marketplace");
    if (payButton) {
        payButton.addEventListener("click", function() {
            payForMarketplaceOrder(order, payButton);
        });
    }

    const deliveryCodeButton = card.querySelector(".show-delivery-code");
    if (deliveryCodeButton) {
        deliveryCodeButton.addEventListener("click", function() {
            showMarketplaceDeliveryCode(order, deliveryCodeButton);
        });
    }

    return card;

}


async function showMarketplaceDeliveryCode(order, button) {
    button.disabled = true;
    button.textContent = "LOADING CODE...";
    try {
        const getCode = firebase.functions().httpsCallable("getMarketplaceDeliveryOtp");
        const result = await getCode({ orderId: order.id });
        const code = String(result.data?.deliveryOtp || "");
        if (!/^\d{6}$/.test(code)) throw new Error("The delivery code is not available yet.");
        alert("Your delivery verification code is " + code + ". Share it with your assigned delivery partner only when the order has arrived.");
    } catch (error) {
        console.error("Marketplace delivery code retrieval failed:", error);
        alert(error.message || "Unable to retrieve your delivery code.");
    } finally {
        button.disabled = false;
        button.textContent = "SHOW DELIVERY CODE";
    }
}

async function acceptMarketplaceQuote(order, button) {
    button.disabled = true;
    button.textContent = "ACCEPTING...";
    try {
        const acceptQuote = firebase.functions().httpsCallable("acceptMarketplaceDeliveryQuote");
        await acceptQuote({ orderId: order.id });
        alert("Delivery quote accepted. You can now pay the confirmed order total with your wallet.");
    } catch (error) {
        console.error("Marketplace quote acceptance failed:", error);
        alert(error.message || "Unable to accept this delivery quote.");
        button.disabled = false;
        button.textContent = "REVIEW & ACCEPT QUOTE";
    }
}

async function payForMarketplaceOrder(order, button) {
    const amount = Number(order.total);
    if (!Number.isFinite(amount) || amount <= 0) {
        alert("The confirmed order total is invalid.");
        return;
    }
    button.disabled = true;
    button.textContent = "PROCESSING...";
    try {
        const payWithWallet = firebase.functions().httpsCallable("payWithWallet");
        const result = await payWithWallet({
            paymentType: "MARKETPLACE",
            amount,
            reference: order.orderReference || ("DRM-" + order.id),
            orderId: order.id,
            item: "Marketplace Order"
        });
        if (!result.data || result.data.success !== true) {
            throw new Error("Wallet payment was not confirmed.");
        }
        alert("Payment successful. Your order is now confirmed.");
    } catch (error) {
        console.error("Marketplace wallet payment failed:", error);
        alert(error.message || "Unable to complete wallet payment.");
        button.disabled = false;
        button.textContent = "PAY WITH WALLET";
    }
}

/*
==================================================
ORDER DETAILS
==================================================
*/


function openOrderDetails(
    order
) {

    const status =
        normalizeStatus(
            order.status
        );


    const items =
        Array.isArray(
            order.items
        )
            ? order.items
            : [];


    const total =
        getOrderTotal(
            order
        );

    const deliveryAddressText = typeof order.deliveryAddress === "string"
        ? order.deliveryAddress
        : [order.deliveryAddress?.address, order.deliveryAddress?.city, order.deliveryAddress?.state, order.deliveryAddress?.country]
            .filter(Boolean)
            .join(", ");


    const vendorName =
        order.vendorName ||
        order.vendor?.name ||
        "Marketplace Vendor";


    const itemHTML =
        items.map(
            function(item) {

                const name =
                    item.name ||
                    item.productName ||
                    "Product";


                const quantity =
                    Number(
                        item.quantity ||
                        1
                    );


                const price =
                    Number(
                        item.price ||
                        item.customerPrice ||
                        0
                    );


                return `

                    <div class="detail-row">

                        <span>
                            ${escapeHTML(name)}
                            × ${quantity}
                        </span>

                        <strong>
                            ₦${formatMoney(
                                price * quantity
                            )}
                        </strong>

                    </div>

                `;

            }
        )
        .join("");


    const platformFee =
        Number(
            order.platformFee ||
            order.vendorPlatformFee ||
            0
        );


    const subtotal =
        Number(
            order.subtotal ||
            0
        );


    const deliveryFee =
        Number(
            order.deliveryFee ||
            0
        );


    orderDetails.innerHTML = `

        <h2 class="details-title">
            Order Details
        </h2>

        <p class="details-subtitle">

            ${escapeHTML(
                order.orderNumber ||
                order.orderReference ||
                order.id
            )}

        </p>


        <div class="detail-row">

            <span>
                Vendor
            </span>

            <strong>
                ${escapeHTML(vendorName)}
            </strong>

        </div>


        <div class="detail-row">

            <span>
                Status
            </span>

            <strong>
                ${formatStatus(status)}
            </strong>

        </div>


        ${order.deliveryQuote ? `
            <div class="detail-row">
                <span>Fulfilment method</span>
                <strong>${escapeHTML(order.deliveryQuote.fulfilmentMethod || "MANUAL")}</strong>
            </div>
            ${order.deliveryQuote.hub ? `
                <div class="detail-row">
                    <span>Consolidation hub</span>
                    <strong>${escapeHTML(order.deliveryQuote.hub.name || "Marketplace Hub")}</strong>
                </div>
                <div class="detail-row">
                    <span>Hub intake status</span>
                    <strong>${escapeHTML(order.hubIntakeStatus || "PENDING")}</strong>
                </div>
                ${order.deliveryQuote.firstMilePlan ? `
                    <div class="detail-row">
                        <span>Vendor-to-hub responsibility</span>
                        <strong>${escapeHTML(order.deliveryQuote.firstMilePlan.responsibility || "")}</strong>
                    </div>
                    <div class="detail-row">
                        <span>First-mile cost payer</span>
                        <strong>${escapeHTML(order.deliveryQuote.firstMilePlan.payer || "")}</strong>
                    </div>
                    <div class="detail-row">
                        <span>Recorded first-mile cost</span>
                        <strong>₦${Number(order.deliveryQuote.firstMilePlan.cost || 0).toLocaleString("en-NG")}</strong>
                    </div>
                ` : ""}
            ` : ""}
            ${order.deliveryQuote.routePlan ? `
                <div class="detail-row">
                    <span>Optimized road distance</span>
                    <strong>${Number(order.deliveryQuote.routePlan.distanceKm || 0).toFixed(2)} km</strong>
                </div>
                <div class="detail-row">
                    <span>Estimated travel time</span>
                    <strong>${Math.round(Number(order.deliveryQuote.routePlan.durationMinutes || 0))} minutes</strong>
                </div>
                <div class="detail-row">
                    <span>Vendor pickup sequence</span>
                    <strong>${(order.deliveryQuote.routePlan.orderedVendorNames || []).map(escapeHTML).join(" → ")}</strong>
                </div>
                <div class="detail-row">
                    <span>Package weight</span>
                    <strong>${Number(order.deliveryQuote.routePlan.packageWeightKg || 0).toFixed(2)} kg</strong>
                </div>
            ` : ""}
            ${order.deliveryQuote.notes ? `
                <div class="detail-row">
                    <span>Delivery quote notes</span>
                    <strong>${escapeHTML(order.deliveryQuote.notes)}</strong>
                </div>
            ` : ""}
        ` : ""}

        ${order.deliveryStatus ? `<div class="detail-row"><span>Delivery status</span><strong>${escapeHTML(String(order.deliveryStatus).replace(/_/g, " "))}</strong></div>` : ""}

        <div class="detail-row">

            <span>
                Payment
            </span>

            <strong>
                ${escapeHTML(
                    order.paymentStatus === "NOT_DUE"
                        ? "AWAITING DELIVERY QUOTE"
                        : (order.paymentStatus || "PAID")
                )}
            </strong>

        </div>

        ${order.paymentStatus === "REFUNDED" ? `
            <div class="detail-row">
                <span>Refunded to Dreypella wallet</span>
                <strong>₦${Number(order.refundAmount || 0).toLocaleString("en-NG")}</strong>
            </div>
            ${order.refundReason ? `<div class="detail-row"><span>Refund reason</span><strong>${escapeHTML(order.refundReason)}</strong></div>` : ""}
        ` : ""}

        ${
            order.deliveryAddress
                ? `

                    <div class="detail-row">

                        <span>
                            Delivery Address
                        </span>

                        <strong>
                            ${escapeHTML(
                                deliveryAddressText
                            )}
                        </strong>

                    </div>

                `
                : ""
        }


        <div class="tracking-box">

            <h3>
                Order Progress
            </h3>


            ${createTrackingStep(
                "PENDING",
                status,
                "Order Received"
            )}


            ${createTrackingStep(
                "CONFIRMED",
                status,
                "Order Confirmed"
            )}


            ${createTrackingStep(
                "PROCESSING",
                status,
                "Preparing Order"
            )}


            ${createTrackingStep(
                "READY",
                status,
                "Ready for Delivery"
            )}


            ${createTrackingStep(
                "OUT_FOR_DELIVERY",
                status,
                "Out for Delivery"
            )}


            ${createTrackingStep(
                "DELIVERED",
                status,
                "Delivered"
            )}

        </div>


        <div class="order-items">

            ${itemHTML}

        </div>


        ${
            subtotal > 0
                ? `

                    <div class="detail-row">

                        <span>
                            Subtotal
                        </span>

                        <strong>
                            ₦${formatMoney(subtotal)}
                        </strong>

                    </div>

                `
                : ""
        }


        ${
            platformFee > 0
                ? `

                    <div class="detail-row">

                        <span>
                            Platform Charge
                        </span>

                        <strong>
                            ₦${formatMoney(platformFee)}
                        </strong>

                    </div>

                `
                : ""
        }


        ${
            deliveryFee > 0
                ? `

                    <div class="detail-row">

                        <span>
                            Delivery Fee
                        </span>

                        <strong>
                            ₦${formatMoney(deliveryFee)}
                        </strong>

                    </div>

                `
                : ""
        }


        <div class="detail-row">

            <span>
                Total
            </span>

            <strong>
                ${total === null ? "Awaiting quote" : "₦" + formatMoney(total)}
            </strong>

        </div>


        ${
            status === "OUT_FOR_DELIVERY"
                ? `

                    <button
                        class="track-button"
                        type="button"
                        onclick="trackOrder('${escapeAttribute(
                            order.id
                        )}')"
                    >
                        TRACK DELIVERY
                    </button>

                `
                : ""
        }

    `;


    orderModal.classList.remove(
        "hidden"
    );

}


/*
==================================================
TRACKING
==================================================
*/


function trackOrder(
    orderId
) {

    window.location.href =
        "delivery-tracking.html?order=" +
        encodeURIComponent(
            orderId
        );

}


/*
==================================================
TRACKING STEP
==================================================
*/


function createTrackingStep(
    step,
    currentStatus,
    title
) {

    const active =
        isStatusReached(
            step,
            currentStatus
        );


    return `

        <div
            class="tracking-step ${
                active
                    ? "active"
                    : ""
            }"
        >

            <span class="step-dot"></span>

            <span>
                ${title}
            </span>

        </div>

    `;

}


/*
==================================================
STATUS ORDER
==================================================
*/


const statusOrder = [

    "PENDING",
    "CONFIRMED",
    "PROCESSING",
    "READY",
    "OUT_FOR_DELIVERY",
    "DELIVERED"

];


function isStatusReached(
    step,
    current
) {

    if (
        current ===
        "CANCELLED"
    ) {

        return false;

    }


    const stepIndex =
        statusOrder.indexOf(
            step
        );


    const currentIndex =
        statusOrder.indexOf(
            current
        );


    if (
        stepIndex === -1 ||
        currentIndex === -1
    ) {

        return false;

    }


    return (
        stepIndex <=
        currentIndex
    );

}


/*
==================================================
NORMALIZE STATUS
==================================================
*/


function normalizeStatus(
    status
) {

    if (!status) {

        return "PENDING";

    }


    const value =
        String(
            status
        )
        .toUpperCase()
        .trim();


    const aliases = {

        PENDING_PAYMENT:
            "PENDING",

        AWAITING_VENDOR_CONFIRMATION:
            "PENDING",

        AWAITING_DELIVERY_QUOTE:
            "PENDING",

        AWAITING_PAYMENT:
            "PENDING",

        AWAITING_CUSTOMER_QUOTE_ACCEPTANCE:
            "PENDING",

        ORDERED:
            "PENDING",

        ACCEPTED:
            "CONFIRMED",

        PREPARING:
            "PROCESSING",

        READY_FOR_PICKUP:
            "READY",

        DELIVERY:
            "OUT_FOR_DELIVERY",

        SHIPPED:
            "OUT_FOR_DELIVERY",

        COMPLETED:
            "DELIVERED",

        CANCEL:
            "CANCELLED",

        CANCELED:
            "CANCELLED"

    };


    return (
        aliases[value] ||
        value
    );

}


/*
==================================================
STATUS TEXT
==================================================
*/


function formatStatus(
    status
) {

    const labels = {

        PENDING:
            "PENDING",

        CONFIRMED:
            "CONFIRMED",

        PROCESSING:
            "PROCESSING",

        READY:
            "READY",

        OUT_FOR_DELIVERY:
            "OUT FOR DELIVERY",

        DELIVERED:
            "DELIVERED",

        CANCELLED:
            "CANCELLED"

    };


    return (
        labels[status] ||
        status
            .replace(
                /_/g,
                " "
            )
    );

}


/*
==================================================
STATUS CSS
==================================================
*/


function statusClass(
    status
) {

    return String(
        status
    )
    .toLowerCase()
    .replace(
        /_/g,
        "-"
    );

}


/*
==================================================
ORDER TOTAL
==================================================
*/


function getOrderTotal(order) {
    if (order.total !== undefined && order.total !== null) {
        return Number(order.total);
    }
    if (order.customerTotal !== undefined && order.customerTotal !== null) {
        return Number(order.customerTotal);
    }
    if (order.totalAmount !== undefined && order.totalAmount !== null) {
        return Number(order.totalAmount);
    }
    if (order.deliveryQuoteStatus && order.deliveryQuoteStatus !== "ACCEPTED") {
        return null;
    }
    const items = Array.isArray(order.items) ? order.items : [];
    return items.reduce(function(total, item) {
        const price = Number(item.customerPrice || item.price || 0);
        const quantity = Number(item.quantity || 1);
        return total + price * quantity;
    }, 0);
}

/*
==================================================
DATE
==================================================
*/


function formatDate(
    timestamp
) {

    if (!timestamp) {

        return "Date unavailable";

    }


    try {

        const date =
            timestamp.toDate
                ? timestamp.toDate()
                : new Date(
                    timestamp
                );


        return date.toLocaleDateString(
            "en-NG",
            {
                day:
                    "numeric",

                month:
                    "short",

                year:
                    "numeric",

                hour:
                    "numeric",

                minute:
                    "2-digit"
            }
        );

    }
    catch(error) {

        return "Date unavailable";

    }

}


/*
==================================================
TIMESTAMP
==================================================
*/


function getTimestampValue(
    timestamp
) {

    if (!timestamp) {

        return 0;

    }


    try {

        if (
            timestamp.toMillis
        ) {

            return timestamp.toMillis();

        }


        return new Date(
            timestamp
        ).getTime();

    }
    catch(error) {

        return 0;

    }

}


/*
==================================================
MONEY
==================================================
*/


function formatMoney(
    amount
) {

    return Number(
        amount || 0
    ).toLocaleString(
        "en-NG",
        {
            minimumFractionDigits:
                0,

            maximumFractionDigits:
                2
        }
    );

}


/*
==================================================
ERROR
==================================================
*/


function showError(
    message
) {

    orderMessage.textContent =
        message;

    orderMessage.className =
        "message error";

}


/*
==================================================
ESCAPE HTML
==================================================
*/


function escapeHTML(
    value
) {

    if (
        value === undefined ||
        value === null
    ) {

        return "";

    }


    return String(value)

        .replace(
            /&/g,
            "&amp;"
        )

        .replace(
            /</g,
            "&lt;"
        )

        .replace(
            />/g,
            "&gt;"
        )

        .replace(
            /"/g,
            "&quot;"
        )

        .replace(
            /'/g,
            "&#039;"
        );

}


/*
==================================================
ESCAPE ATTRIBUTE
==================================================
*/


function escapeAttribute(
    value
) {

    return String(
        value || ""
    )
    .replace(
        /'/g,
        "\\'"
    );

}


/*
==================================================
CLOSE MODAL
==================================================
*/


closeModal.addEventListener(
    "click",
    function() {

        orderModal.classList.add(
            "hidden"
        );

    }
);


orderModal.addEventListener(
    "click",
    function(event) {

        if (
            event.target ===
            orderModal
        ) {

            orderModal.classList.add(
                "hidden"
            );

        }

    }
);


/*
==================================================
CLEANUP
==================================================
*/


window.addEventListener(
    "beforeunload",
    function() {

        if (
            unsubscribeOrders
        ) {

            unsubscribeOrders();

        }

    }
);