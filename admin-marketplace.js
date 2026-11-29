/*
    =========================================
    DREYPELLA RIDE
    ADMIN MARKETPLACE MANAGEMENT
    =========================================

    Firestore collections:

        vendors
        products
        marketplaceOrders
        marketplaceCategories

    Vendor platform charge:

        5%

    Example:

        Vendor price = ₦10,000

        Platform fee = ₦500

        Customer price = ₦10,500

    IMPORTANT:

    This page is for ADMIN CONTROL.

    The customer should never be shown
    the internal vendor/platform split.
*/


const auth =
    firebase.auth();

const db =
    firebase.firestore();


/*
    =========================================
    ADMIN CONFIGURATION
    =========================================
*/


const PLATFORM_FEE_PERCENT =
    5;


/*
    =========================================
    ELEMENTS
    =========================================
*/


const totalVendors =
    document.getElementById(
        "totalVendors"
    );

const pendingVendors =
    document.getElementById(
        "pendingVendors"
    );

const totalProducts =
    document.getElementById(
        "totalProducts"
    );

const pendingProducts =
    document.getElementById(
        "pendingProducts"
    );

const totalOrders =
    document.getElementById(
        "totalOrders"
    );

const platformRevenue =
    document.getElementById(
        "platformRevenue"
    );


const vendorList =
    document.getElementById(
        "vendorList"
    );

const productList =
    document.getElementById(
        "productList"
    );

const orderList =
    document.getElementById(
        "orderList"
    );

const categoryList =
    document.getElementById(
        "categoryList"
    );


const vendorFilter =
    document.getElementById(
        "vendorFilter"
    );

const productFilter =
    document.getElementById(
        "productFilter"
    );

const orderFilter =
    document.getElementById(
        "orderFilter"
    );


const managementModal =
    document.getElementById(
        "managementModal"
    );

const modalContent =
    document.getElementById(
        "modalContent"
    );

const closeModal =
    document.getElementById(
        "closeModal"
    );


let vendorsCache = [];

let productsCache = [];

let ordersCache = [];

let deliveryJobsCache = [];

let deliveryPartnersCache = [];

let categoriesCache = [];


/*
    =========================================
    ADMIN AUTHENTICATION
    =========================================
*/


auth.onAuthStateChanged(
    async function(user) {

        if (!user) {

            window.location.href =
                "admin-login.html";

            return;

        }


        /*
            IMPORTANT:

            Replace this check with your
            existing admin-role structure
            if your project already has one.
        */


        try {

            const adminDoc =
                await db
                    .collection("admins")
                    .doc(user.uid)
                    .get();


            if (
                !adminDoc.exists
            ) {

                console.error(
                    "User is not an administrator."
                );


                await auth.signOut();


                window.location.href =
                    "admin-login.html";


                return;

            }


            initializeAdminMarketplace();

        }
        catch(error) {

            console.error(
                "Admin verification error:",
                error
            );

        }

    }
);


/*
    =========================================
    INITIALIZE
    =========================================
*/


function initializeAdminMarketplace() {

    loadVendors();

    loadProducts();

    loadOrders();

    loadDeliveryJobs();

    loadAvailableDeliveryPartners();

    loadCategories();

}


/*
    =========================================
    VENDORS
    =========================================
*/


function loadVendors() {

    db.collection("vendors")

        .orderBy(
            "createdAt",
            "desc"
        )

        .onSnapshot(

            function(snapshot) {

                vendorsCache = [];


                snapshot.forEach(
                    function(doc) {

                        vendorsCache.push({

                            id:
                                doc.id,

                            ...doc.data()

                        });

                    }
                );


                renderVendors();

                updateVendorStats();

            },

            function(error) {

                console.error(
                    "Vendor loading error:",
                    error
                );


                vendorList.innerHTML =
                    errorMessage(
                        "Unable to load vendors."
                    );

            }

        );

}


function renderVendors() {

    const filter =
        vendorFilter.value;


    const vendors =
        vendorsCache.filter(
            function(vendor) {

                if (
                    filter ===
                    "ALL"
                ) {

                    return true;

                }


                return (
                    normalizeStatus(
                        vendor.status
                    ) ===
                    filter
                );

            }
        );


    if (
        vendors.length === 0
    ) {

        vendorList.innerHTML =
            emptyMessage(
                "No vendors found."
            );

        return;

    }


    vendorList.innerHTML = "";


    vendors.forEach(
        function(vendor) {

            const card =
                document.createElement(
                    "div"
                );


            card.className =
                "data-card";


            const status =
                normalizeStatus(
                    vendor.status ||
                    "PENDING"
                );


            card.innerHTML = `

                <div class="data-main">

                    <h3>
                        ${escapeHTML(
                            vendor.businessName ||
                            vendor.storeName ||
                            vendor.name ||
                            "Unnamed Vendor"
                        )}
                    </h3>


                    <p>
                        Owner:
                        <strong>
                            ${escapeHTML(
                                vendor.ownerName ||
                                vendor.name ||
                                "—"
                            )}
                        </strong>
                    </p>


                    <p>
                        Category:
                        ${escapeHTML(
                            vendor.category ||
                            vendor.businessType ||
                            "General"
                        )}
                    </p>


                    <p>
                        Phone:
                        ${escapeHTML(
                            vendor.phone ||
                            vendor.phoneNumber ||
                            "—"
                        )}
                    </p>


                    <p>

                        Status:

                        <span class="
                            status
                            status-${status.toLowerCase()}
                        ">
                            ${status}
                        </span>

                    </p>

                </div>


                <div class="data-actions">

                    <button
                        class="action-button view"
                        data-action="view-vendor"
                        data-id="${vendor.id}"
                    >
                        VIEW
                    </button>


                    ${
                        status !== "APPROVED"
                        ?

                        `
                        <button
                            class="action-button approve"
                            data-action="approve-vendor"
                            data-id="${vendor.id}"
                        >
                            APPROVE
                        </button>
                        `

                        :

                        ""
                    }


                    ${
                        status !== "SUSPENDED"
                        ?

                        `
                        <button
                            class="action-button suspend"
                            data-action="suspend-vendor"
                            data-id="${vendor.id}"
                        >
                            SUSPEND
                        </button>
                        `

                        :

                        ""
                    }

                    ${status === "PENDING" ? `
                        <button
                            class="action-button reject"
                            data-action="reject-vendor"
                            data-id="${vendor.id}"
                        >
                            REJECT
                        </button>
                    ` : ""}

                </div>

            `;


            vendorList.appendChild(
                card
            );

        }
    );

}


/*
    =========================================
    VENDOR ACTIONS
    =========================================
*/


async function updateVendorStatus(vendorId, status) {
    try {
        const updateStatus = firebase.functions().httpsCallable("updateMarketplaceVendorStatus");
        await updateStatus({ vendorId, status });
        alert("Vendor status updated to " + status + ".");
    } catch (error) {
        console.error("Vendor status error:", error);
        alert(error.message || "Unable to update vendor.");
    }
}


/*
    =========================================
    PRODUCTS
    =========================================
*/


function loadProducts() {

    db.collection("products")

        .orderBy(
            "createdAt",
            "desc"
        )

        .onSnapshot(

            function(snapshot) {

                productsCache = [];


                snapshot.forEach(
                    function(doc) {

                        productsCache.push({

                            id:
                                doc.id,

                            ...doc.data()

                        });

                    }
                );


                renderProducts();

                updateProductStats();

            },

            function(error) {

                console.error(
                    "Product loading error:",
                    error
                );


                productList.innerHTML =
                    errorMessage(
                        "Unable to load products."
                    );

            }

        );

}


function renderProducts() {

    const filter =
        productFilter.value;


    const products =
        productsCache.filter(
            function(product) {

                if (
                    filter ===
                    "ALL"
                ) {

                    return true;

                }


                const status =
                    normalizeStatus(
                        product.status ||
                        "PENDING"
                    );


                if (
                    filter ===
                    "OUT_OF_STOCK"
                ) {

                    return Number(
                        product.stockQuantity ?? product.stock ?? 0
                    ) <= 0;

                }


                return (
                    status ===
                    filter
                );

            }
        );


    if (
        products.length === 0
    ) {

        productList.innerHTML =
            emptyMessage(
                "No products found."
            );

        return;

    }


    productList.innerHTML = "";


    products.forEach(
        function(product) {

            const vendorPrice =
                Number(
                    product.vendorPrice ??
                    product.price ??
                    0
                );


            const platformFee =
                calculatePlatformFee(
                    vendorPrice
                );


            const customerPrice =
                Number(
                    product.customerPrice ??
                    (
                        vendorPrice +
                        platformFee
                    )
                );


            const status =
                normalizeStatus(
                    product.status ||
                    "PENDING"
                );


            const stock =
                Number(
                    product.stockQuantity ?? product.stock ?? 0
                );


            const card =
                document.createElement(
                    "div"
                );


            card.className =
                "data-card";


            card.innerHTML = `

                <div class="data-main">

                    <h3>
                        ${escapeHTML(
                            product.name ||
                            product.productName ||
                            "Unnamed Product"
                        )}
                    </h3>


                    <p>
                        Vendor:
                        <strong>
                            ${escapeHTML(
                                product.vendorName ||
                                "Marketplace Vendor"
                            )}
                        </strong>
                    </p>


                    <p>
                        Category:
                        ${escapeHTML(
                            product.category ||
                            "General"
                        )}
                    </p>


                    <div class="product-price">

                        <span class="vendor-price">

                            Vendor:
                            ₦${formatMoney(
                                vendorPrice
                            )}

                        </span>


                        <span class="fee">

                            +5%:
                            ₦${formatMoney(
                                platformFee
                            )}

                        </span>


                        <span class="customer-price">

                            Customer:
                            ₦${formatMoney(
                                customerPrice
                            )}

                        </span>

                    </div>


                    <p>
                        Stock:
                        ${stock}
                    </p>


                    <p>

                        Status:

                        <span class="
                            status
                            status-${status.toLowerCase()}
                        ">
                            ${status}
                        </span>

                    </p>

                </div>


                <div class="data-actions">

                    <button
                        class="action-button view"
                        data-action="view-product"
                        data-id="${product.id}"
                    >
                        VIEW
                    </button>


                    ${
                        status !== "APPROVED"
                        ?

                        `
                        <button
                            class="action-button approve"
                            data-action="approve-product"
                            data-id="${product.id}"
                        >
                            APPROVE
                        </button>
                        `

                        :

                        ""
                    }


                    ${
                        status !== "REJECTED"
                        ?

                        `
                        <button
                            class="action-button reject"
                            data-action="${status === "APPROVED" ? "deactivate-product" : "reject-product"}"
                            data-id="${product.id}"
                        >
                            ${status === "APPROVED" ? "DEACTIVATE" : "REJECT"}
                        </button>
                        `

                        :

                        ""
                    }

                </div>

            `;


            productList.appendChild(
                card
            );

        }
    );

}


/*
    =========================================
    PRODUCT ACTIONS
    =========================================
*/


async function updateProductStatus(productId, status) {
    try {
        if (status === "APPROVED") {
            const approveProduct = firebase.functions().httpsCallable("approveMarketplaceProduct");
            await approveProduct({ productId });
        } else if (status === "INACTIVE") {
            const reason = window.prompt("Reason for deactivating this published product (optional):", "");
            if (reason === null) return;
            const deactivateProduct = firebase.functions().httpsCallable("deactivateMarketplaceProductAdmin");
            await deactivateProduct({ productId, reason });
        } else {
            const reason = window.prompt("Reason for rejecting this product (optional):", "");
            if (reason === null) return;
            const rejectProduct = firebase.functions().httpsCallable("rejectMarketplaceProduct");
            await rejectProduct({ productId, reason });
        }
        alert(status === "APPROVED" ? "Product approved and published." : status === "INACTIVE" ? "Product deactivated." : "Product rejected.");
    } catch (error) {
        console.error("Product status error:", error);
        alert(error.message || "Unable to update product status.");
    }
}

function loadAvailableDeliveryPartners() {
    db.collection("partnerLocations")
        .where("online", "==", true)
        .onSnapshot(snapshot => {
            const now = Date.now();
            deliveryPartnersCache = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(partner => {
                if (partner.available !== true || !partner.lastUpdated || typeof partner.lastUpdated.toMillis !== "function") return false;
                const age = now - partner.lastUpdated.toMillis();
                return age >= -10000 && age <= 60000;
            });
        }, error => {
            console.error("Available delivery partners load failed:", error);
            deliveryPartnersCache = [];
        });
}

function loadDeliveryJobs() {
    db.collection("marketplaceDeliveryJobs")
        .orderBy("createdAt", "desc")
        .onSnapshot(snapshot => {
            deliveryJobsCache = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            renderOrders();
        }, error => {
            console.error("Marketplace delivery jobs load failed:", error);
        });
}

/*
    =========================================
    ORDERS
    =========================================
*/


function loadOrders() {

    db.collection(
        "marketplaceOrders"
    )

        .orderBy(
            "createdAt",
            "desc"
        )

        .onSnapshot(

            function(snapshot) {

                ordersCache = [];


                snapshot.forEach(
                    function(doc) {

                        ordersCache.push({

                            id:
                                doc.id,

                            ...doc.data()

                        });

                    }
                );


                renderOrders();

                updateOrderStats();

            },

            function(error) {

                console.error(
                    "Order loading error:",
                    error
                );


                orderList.innerHTML =
                    errorMessage(
                        "Unable to load marketplace orders."
                    );

            }

        );

}


function renderOrders() {

    const filter =
        orderFilter.value;


    const orders =
        ordersCache.filter(
            function(order) {

                if (
                    filter ===
                    "ALL"
                ) {

                    return true;

                }


                return (
                    normalizeStatus(
                        order.status ||
                        "PENDING"
                    ) ===
                    filter
                );

            }
        );


    if (
        orders.length === 0
    ) {

        orderList.innerHTML =
            emptyMessage(
                "No marketplace orders found."
            );

        return;

    }


    orderList.innerHTML = "";


    orders.forEach(
        function(order) {

            const customerTotal = Number(
                order.total ??
                order.productTotalBeforeDelivery ??
                order.totalAmount ??
                order.customerTotal ??
                order.amount ??
                0
            );

            const deliveryJob = deliveryJobsCache.find(job => job.orderId === order.id) || null;


            /*
                Prefer the stored platform
                fee created by checkout.

                Fallback calculates 5%.
            */


            const fee = Number(
                order.platformFee ??
                (customerTotal * (PLATFORM_FEE_PERCENT / 105))
            );


            const vendorAmount = Number(
                order.vendorGross ??
                order.vendorAmount ??
                (customerTotal - fee)
            );


            const status =
                normalizeStatus(
                    order.status ||
                    "PENDING"
                );


            const card =
                document.createElement(
                    "div"
                );


            card.className =
                "data-card";


            card.innerHTML = `

                <div class="data-main">

                    <h3>

                        Order

                        #${escapeHTML(
                            order.orderNumber ||
                            order.orderReference ||
                            order.id.substring(0,8)
                        )}

                    </h3>


                    <p>

                        Customer:

                        <strong>
                            ${escapeHTML(
                                order.customerName ||
                                "Customer"
                            )}
                        </strong>

                    </p>


                    <p>

                        Vendor:

                        ${escapeHTML(
                            order.vendorName ||
                            "Vendor"
                        )}

                    </p>

                    ${deliveryJob ? `
                        <p>Delivery Job: <strong>${escapeHTML(deliveryJob.status || "PENDING")}</strong></p>
                        ${deliveryJob.assignedPartnerId ? `<p>Assigned Partner: <strong>${escapeHTML(deliveryJob.assignedPartnerName || deliveryJob.assignedPartnerId)}</strong></p>` : ""}
                    ` : ""}


                    <p>
                        ${order.paymentStatus === "PAID" ? "Customer Paid:" : "Order Total:"}
                        <strong>
                            ${order.total === null || order.total === undefined
                                ? "Awaiting delivery quote"
                                : "₦" + formatMoney(customerTotal)}
                        </strong>
                    </p>


                    <p>

                        Vendor Amount:

                        ₦${formatMoney(
                            vendorAmount
                        )}

                    </p>


                    <p>

                        Dreypella Platform:

                        <strong>
                            ₦${formatMoney(
                                fee
                            )}
                        </strong>

                    </p>


                    <p>

                        Status:

                        <span class="
                            status
                            status-${status.toLowerCase()}
                        ">
                            ${status}
                        </span>

                    </p>

                </div>


                <div class="data-actions">

                    <button
                        class="action-button view"
                        data-action="view-order"
                        data-id="${order.id}"
                    >
                        VIEW
                    </button>

                    ${order.deliveryQuoteStatus === "READY_FOR_QUOTE" || (order.deliveryQuoteStatus === "PENDING_CUSTOMER_ACCEPTANCE" && order.deliveryQuote?.expiresAt && new Date(order.deliveryQuote.expiresAt.toDate ? order.deliveryQuote.expiresAt.toDate() : order.deliveryQuote.expiresAt).getTime() <= Date.now()) || (order.deliveryQuoteStatus === "ACCEPTED" && order.orderStatus === "AWAITING_PAYMENT" && order.paymentStatus !== "PAID") ? `
                        <button
                            class="action-button"
                            data-action="quote-order"
                            data-id="${order.id}"
                        >
                            SET DELIVERY QUOTE
                        </button>
                    ` : ""}

                    ${deliveryJob && deliveryJob.status === "AWAITING_HUB_INTAKE" ? `
                        <button class="action-button" data-action="confirm-hub-intake" data-id="${order.id}">
                            CONFIRM HUB INTAKE
                        </button>
                    ` : ""}

                    ${deliveryJob && deliveryJob.status === "AWAITING_PARTNER_ASSIGNMENT" ? `
                        <button class="action-button" data-action="assign-partner" data-id="${order.id}">
                            ASSIGN DELIVERY PARTNER
                        </button>
                    ` : ""}

                    ${order.paymentStatus !== "PAID" && !["CANCELLED", "VENDOR_UNAVAILABLE"].includes(String(order.orderStatus || "").toUpperCase()) ? `
                        <button class="action-button reject" data-action="cancel-order" data-id="${order.id}">
                            CANCEL ORDER
                        </button>
                    ` : ""}

                    ${order.paymentStatus === "PAID" && !["REFUNDED", "COMPLETED", "DELIVERED"].includes(String(order.orderStatus || "").toUpperCase()) && (!deliveryJob || (!["PICKED_UP", "COLLECTING", "IN_TRANSIT", "DELIVERED", "COMPLETED"].includes(String(deliveryJob.status || "").toUpperCase()) && !(String(deliveryJob.fulfilmentMethod || "").toUpperCase() === "HUB" && deliveryJob.hubIntakeStatus === "CONFIRMED"))) ? `
                        <button class="action-button reject" data-action="refund-order" data-id="${order.id}">
                            REFUND TO WALLET
                        </button>
                    ` : ""}

                </div>

            `;


            orderList.appendChild(card);

            const quoteButton = card.querySelector('[data-action="quote-order"]');
            if (quoteButton) {
                quoteButton.addEventListener("click", function() {
                    issueMarketplaceDeliveryQuote(order, quoteButton);
                });
            }

            const cancelButton = card.querySelector('[data-action="cancel-order"]');
            if (cancelButton) {
                cancelButton.addEventListener("click", function() {
                    cancelMarketplaceOrder(order, cancelButton);
                });
            }

            const assignButton = card.querySelector('[data-action="assign-partner"]');
            if (assignButton && deliveryJob) {
                assignButton.addEventListener("click", function() {
                    assignMarketplaceDeliveryPartner(deliveryJob, assignButton);
                });
            }

        }
    );

}


async function assignMarketplaceDeliveryPartner(job, button) {
    const availableList = deliveryPartnersCache.map(partner =>
        (partner.partnerName || "Delivery Partner") + " | " + (partner.role || "PARTNER") + " | UID: " + partner.id
    ).join("\n");
    if (!availableList) {
        alert("No online delivery partners with fresh GPS and available status were found. Ask a partner to go online and update their location.");
        return;
    }
    const partnerId = window.prompt("Choose an online, available partner by entering their UID. The server rechecks role and GPS freshness before assignment:\n\n" + availableList);
    if (!partnerId || !partnerId.trim()) return;
    button.disabled = true;
    button.textContent = "ASSIGNING...";
    try {
        const assignPartner = firebase.functions().httpsCallable("assignMarketplaceDeliveryPartner");
        await assignPartner({ jobId: job.id, partnerId: partnerId.trim() });
        alert("Delivery partner assigned. The partner can now access the pickup and delivery details for this job.");
    } catch (error) {
        console.error("Marketplace delivery partner assignment failed:", error);
        alert(error.message || "Unable to assign this delivery partner.");
        button.disabled = false;
        button.textContent = "ASSIGN DELIVERY PARTNER";
    }
}

async function confirmMarketplaceHubIntake(orderId, button) {
    const intakeNotes = window.prompt("Confirm that every vendor parcel has been physically received, counted and checked at the approved hub. Add intake notes:", "All vendor parcels received and checked.");
    if (intakeNotes === null || !intakeNotes.trim()) return;
    button.disabled = true;
    button.textContent = "CONFIRMING...";
    try {
        const confirmIntake = firebase.functions().httpsCallable("confirmMarketplaceHubIntake");
        await confirmIntake({ orderId, intakeNotes: intakeNotes.trim() });
        alert("Hub intake confirmed. The order is now ready for final-mile partner assignment.");
    } catch (error) {
        console.error("Marketplace hub intake confirmation failed:", error);
        alert(error.message || "Unable to confirm hub intake.");
        button.disabled = false;
        button.textContent = "CONFIRM HUB INTAKE";
    }
}

async function refundMarketplaceOrder(order, button) {
    const reason = window.prompt("Reason for refunding this paid Marketplace order to the customer's Dreypella wallet:", "Order cancelled before dispatch");
    if (reason === null || !reason.trim()) return;
    if (!window.confirm("Refund ₦" + Number(order.paidAmount || order.total || 0).toLocaleString("en-NG") + " to the customer's wallet and cancel this order?")) return;
    button.disabled = true;
    button.textContent = "REFUNDING...";
    try {
        const refund = firebase.functions().httpsCallable("refundMarketplaceOrderToWallet");
        const result = await refund({ orderId: order.id, reason: reason.trim() });
        alert("Refund completed. Amount: ₦" + Number(result.data?.amount || order.paidAmount || order.total || 0).toLocaleString("en-NG"));
    } catch (error) {
        console.error("Marketplace refund failed:", error);
        alert(error.message || "Unable to refund this order.");
        button.disabled = false;
        button.textContent = "REFUND TO WALLET";
    }
}

async function cancelMarketplaceOrder(order, button) {
    const reason = window.prompt("Reason for cancelling this unpaid Marketplace order:", "Vendor unable to fulfil or order withdrawn");
    if (reason === null) return;
    button.disabled = true;
    button.textContent = "CANCELLING...";
    try {
        const cancelOrder = firebase.functions().httpsCallable("cancelMarketplaceOrder");
        await cancelOrder({ orderId: order.id, reason });
        alert("Marketplace order cancelled. Reserved stock has been restored where applicable.");
    } catch (error) {
        console.error("Marketplace order cancellation failed:", error);
        alert(error.message || "Unable to cancel this order.");
        button.disabled = false;
        button.textContent = "CANCEL ORDER";
    }
}

async function issueMarketplaceDeliveryQuote(order, button) {
    const choice = window.prompt(
        "Choose fulfilment:\n1 = DIRECT (optimized route and automatic pricing)\n2 = HUB (approved hub, documented first-mile cost, manual final-mile fee)\n3 = MANUAL (admin-confirmed arrangement)\n\nEnter 1, 2 or 3:",
        "1"
    );
    if (choice === null) return;
    const fulfilmentMethod = String(choice).trim() === "1" ? "DIRECT" : String(choice).trim() === "2" ? "HUB" : String(choice).trim() === "3" ? "MANUAL" : "";
    if (!fulfilmentMethod) {
        alert("Choose 1 for Direct, 2 for Hub or 3 for Manual.");
        return;
    }

    let partnerId = null;
    let hubId = null;
    let deliveryFee = null;
    let firstMileResponsibility = null;
    let firstMilePayer = null;
    let firstMileCost = null;
    let firstMileNotes = null;

    if (fulfilmentMethod === "DIRECT") {
        const eligible = (deliveryPartnersCache || []).filter(partner =>
            partner.available === true && partner.online === true &&
            partner.lastUpdated && typeof partner.lastUpdated.toMillis === "function"
        );
        if (!eligible.length) {
            alert("No online partner with fresh GPS is currently available. Refresh partner locations or issue a manual quote.");
            return;
        }
        const choices = eligible.map(partner =>
            String(partner.id) + " — " + String(partner.name || partner.displayName || partner.role || "Partner") +
            " (" + String(partner.role || "PARTNER") + ")"
        ).join("\n");
        partnerId = window.prompt("Enter the exact partner ID from this fresh list:\n\n" + choices, eligible[0].id);
        if (partnerId === null || !eligible.some(partner => partner.id === partnerId.trim())) {
            alert("Select an available partner ID from the list.");
            return;
        }
    }

    if (fulfilmentMethod === "HUB") {
        try {
            const hubsSnapshot = await db.collection("marketplaceHubs").where("status", "==", "APPROVED").get();
            const hubs = hubsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            if (!hubs.length) {
                alert("No approved Marketplace hubs are registered. Add a hub in Marketplace Hub Management first.");
                return;
            }
            const hubChoices = hubs.map(hub => hub.id + " — " + String(hub.name || "Hub") + " (" + String(hub.city || "") + ")").join("\n");
            hubId = window.prompt("Choose the approved hub by entering its exact ID:\n\n" + hubChoices, hubs[0].id);
            if (hubId === null || !hubs.some(hub => hub.id === hubId.trim())) {
                alert("Select an approved hub from the list.");
                return;
            }
        } catch (error) {
            alert(error.message || "Unable to load approved hubs.");
            return;
        }

        firstMileResponsibility = window.prompt("Who is responsible for transporting vendor parcels to the hub? Enter VENDOR, DREYPELLA or THIRD_PARTY:", "VENDOR");
        if (firstMileResponsibility === null) return;
        firstMileResponsibility = firstMileResponsibility.trim().toUpperCase();
        firstMilePayer = window.prompt("Who pays the recorded first-mile cost? Enter CUSTOMER, VENDOR or DREYPELLA:", "CUSTOMER");
        if (firstMilePayer === null) return;
        firstMilePayer = firstMilePayer.trim().toUpperCase();
        const firstMileCostInput = window.prompt("Enter the confirmed vendor-to-hub first-mile cost in NGN. It cannot be assumed free:");
        if (firstMileCostInput === null) return;
        firstMileCost = Number(String(firstMileCostInput).replace(/[₦,\\s]/g, ""));
        if (!Number.isFinite(firstMileCost) || firstMileCost <= 0) {
            alert("A confirmed positive first-mile cost is required.");
            return;
        }
        firstMileNotes = window.prompt("Record the vendor-to-hub transport arrangement, responsible party and cost evidence:");
        if (firstMileNotes === null || !firstMileNotes.trim()) return;
    }

    if (fulfilmentMethod !== "DIRECT") {
        const feeInput = window.prompt("Enter the confirmed total delivery fee in NGN, including any first-mile cost paid by the customer. Do not invent or enter zero.");
        if (feeInput === null) return;
        deliveryFee = Number(String(feeInput).replace(/[₦,\\s]/g, ""));
        if (!Number.isFinite(deliveryFee) || deliveryFee <= 0) {
            alert("Enter a valid delivery fee greater than zero.");
            return;
        }
    }

    const notes = window.prompt(
        fulfilmentMethod === "DIRECT"
            ? "Add operational instructions for this optimized direct route:"
            : fulfilmentMethod === "HUB"
                ? "Record the confirmed hub-to-customer final-mile arrangement and fee basis:"
                : "Record the confirmed delivery arrangement, partner/hub details, and how the delivery fee was established:",
        ""
    );
    if (notes === null || !notes.trim()) {
        alert("Delivery instructions or a documented delivery arrangement is required.");
        return;
    }

    button.disabled = true;
    button.textContent = "CALCULATING QUOTE...";
    try {
        const createQuote = firebase.functions().httpsCallable("createMarketplaceDeliveryQuote");
        const result = await createQuote({
            orderId: order.id,
            deliveryFee,
            fulfilmentMethod,
            partnerId,
            hubId,
            firstMileResponsibility,
            firstMilePayer,
            firstMileCost,
            firstMileNotes,
            notes
        });
        const route = result.data?.routePlan;
        if (fulfilmentMethod === "DIRECT") {
            alert("Direct delivery quote calculated from the selected partner's live GPS origin.\nRoad distance: " + Number(route?.distanceKm || 0).toFixed(2) + " km\nEstimated travel: " + Math.round(route?.durationMinutes || 0) + " minutes\nPickup order: " + (route?.orderedVendorNames || []).join(" → ") + "\nCustomer total: ₦" + Number(result.data?.total || 0).toLocaleString("en-NG"));
        } else {
            alert((fulfilmentMethod === "HUB" ? "Hub quote saved. Vendor-to-hub responsibility and first-mile cost are recorded. Hub intake must be confirmed before assigning the final-mile partner." : "Manual delivery quote saved.") + "\nCustomer total: ₦" + Number(result.data?.total || 0).toLocaleString("en-NG"));
        }
    } catch (error) {
        console.error("Marketplace delivery quote failed:", error);
        alert(error.message || "Unable to save the delivery quote.");
        button.disabled = false;
        button.textContent = "SET DELIVERY QUOTE";
    }
}

/*
    =========================================
    CATEGORIES
    =========================================
*/


function loadCategories() {

    db.collection(
        "marketplaceCategories"
    )

        .orderBy(
            "name"
        )

        .onSnapshot(

            function(snapshot) {

                categoriesCache = [];


                snapshot.forEach(
                    function(doc) {

                        categoriesCache.push({

                            id:
                                doc.id,

                            ...doc.data()

                        });

                    }
                );


                renderCategories();

            },

            function(error) {

                console.error(
                    "Category loading error:",
                    error
                );

            }

        );

}


function renderCategories() {

    if (
        categoriesCache.length === 0
    ) {

        categoryList.innerHTML =
            emptyMessage(
                "No categories created yet."
            );

        return;

    }


    categoryList.innerHTML = "";


    categoriesCache.forEach(
        function(category) {

            const card =
                document.createElement(
                    "div"
                );


            card.className =
                "category-card";


            card.innerHTML = `

                <strong>
                    ${escapeHTML(
                        category.name
                    )}
                </strong>


                <span>
                    ${Number(
                        category.productCount || 0
                    )}
                    products
                </span>

            `;


            categoryList.appendChild(
                card
            );

        }
    );

}


/*
    =========================================
    ADD CATEGORY
    =========================================
*/


document
    .getElementById(
        "addCategoryButton"
    )
    .addEventListener(
        "click",
        addCategory
    );


async function addCategory() {

    const input =
        document.getElementById(
            "categoryInput"
        );


    const name =
        input.value.trim();


    if (!name) {

        alert(
            "Enter a category name."
        );

        return;

    }


    try {

        await db
            .collection(
                "marketplaceCategories"
            )
            .add({

                name:
                    name,

                productCount:
                    0,

                createdAt:
                    firebase.firestore
                        .FieldValue
                        .serverTimestamp()

            });


        input.value =
            "";

    }
    catch(error) {

        console.error(
            "Category error:",
            error
        );


        alert(
            "Unable to add category."
        );

    }

}


/*
    =========================================
    STATS
    =========================================
*/


function updateVendorStats() {

    totalVendors.textContent =
        vendorsCache.length;


    pendingVendors.textContent =
        vendorsCache.filter(
            function(vendor) {

                return (
                    normalizeStatus(
                        vendor.status ||
                        "PENDING"
                    ) ===
                    "PENDING"
                );

            }
        ).length;

}


function updateProductStats() {

    totalProducts.textContent =
        productsCache.length;


    pendingProducts.textContent =
        productsCache.filter(
            function(product) {

                return (
                    normalizeStatus(
                        product.status ||
                        "PENDING"
                    ) ===
                    "PENDING"
                );

            }
        ).length;

}


function updateOrderStats() {

    totalOrders.textContent =
        ordersCache.length;


    let revenue =
        0;


    ordersCache.forEach(
        function(order) {

            /*
                Revenue is taken from
                the stored platform fee.

                If unavailable, calculate
                the 5% portion from the
                customer-facing total.
            */


            const customerTotal =
                Number(
                    order.totalAmount ??
                    order.customerTotal ??
                    order.amount ??
                    0
                );


            const fee =
                Number(
                    order.platformFee ??
                    (
                        customerTotal *
                        5 /
                        105
                    )
                );


            revenue +=
                fee;

        }
    );


    platformRevenue.textContent =
        "₦" +
        formatMoney(
            revenue
        );

}


/*
    =========================================
    FILTER EVENTS
    =========================================
*/


vendorFilter.addEventListener(
    "change",
    renderVendors
);


productFilter.addEventListener(
    "change",
    renderProducts
);


orderFilter.addEventListener(
    "change",
    renderOrders
);


/*
    =========================================
    TAB SYSTEM
    =========================================
*/


document
    .querySelectorAll(
        ".tab-button"
    )
    .forEach(
        function(button) {

            button.addEventListener(
                "click",
                function() {

                    document
                        .querySelectorAll(
                            ".tab-button"
                        )
                        .forEach(
                            function(item) {

                                item.classList.remove(
                                    "active"
                                );

                            }
                        );


                    document
                        .querySelectorAll(
                            ".management-section"
                        )
                        .forEach(
                            function(section) {

                                section.classList.remove(
                                    "active"
                                );

                            }
                        );


                    button.classList.add(
                        "active"
                    );


                    const section =
                        document.getElementById(
                            button.dataset.section +
                            "Section"
                        );


                    if (
                        section
                    ) {

                        section.classList.add(
                            "active"
                        );

                    }

                }
            );

        }
    );


/*
    =========================================
    ACTION DELEGATION
    =========================================
*/


document.addEventListener(
    "click",
    async function(event) {

        const button =
            event.target.closest(
                "[data-action]"
            );


        if (!button) {

            return;

        }


        const action =
            button.dataset.action;


        const id =
            button.dataset.id;


        if (
            action ===
            "approve-vendor"
        ) {

            await updateVendorStatus(
                id,
                "APPROVED"
            );

        }


        if (
            action ===
            "suspend-vendor"
        ) {

            await updateVendorStatus(
                id,
                "SUSPENDED"
            );

        }


        if (action === "reject-vendor") {
            if (!window.confirm("Reject this vendor application? Published products will be deactivated.")) return;
            await updateVendorStatus(id, "REJECTED");
        }

        if (
            action ===
            "approve-product"
        ) {

            await updateProductStatus(
                id,
                "APPROVED"
            );

        }


        if (
            action ===
            "reject-product"
        ) {

            await updateProductStatus(
                id,
                "REJECTED"
            );

        }


        if (action === "deactivate-product") {
            await updateProductStatus(id, "INACTIVE");
        }

        if (
            action ===
            "view-vendor"
        ) {

            const vendor =
                vendorsCache.find(
                    function(item) {

                        return (
                            item.id ===
                            id
                        );

                    }
                );


            if (vendor) {

                showVendorModal(
                    vendor
                );

            }

        }


        if (
            action ===
            "view-product"
        ) {

            const product =
                productsCache.find(
                    function(item) {

                        return (
                            item.id ===
                            id
                        );

                    }
                );


            if (product) {

                showProductModal(
                    product
                );

            }

        }


        if (action === "refund-order") {
            const order = ordersCache.find(item => item.id === id);
            const button = event.target.closest('[data-action="refund-order"]');
            if (order && button) await refundMarketplaceOrder(order, button);
        }

        if (action === "confirm-hub-intake") {
            const button = event.target.closest('[data-action="confirm-hub-intake"]');
            if (button) await confirmMarketplaceHubIntake(id, button);
        }

        if (
            action ===
            "view-order"
        ) {

            const order =
                ordersCache.find(
                    function(item) {

                        return (
                            item.id ===
                            id
                        );

                    }
                );


            if (order) {

                showOrderModal(
                    order
                );

            }

        }

    }
);


/*
    =========================================
    MODALS
    =========================================
*/


function showVendorModal(
    vendor
) {

    modalContent.innerHTML = `

        <h2>
            ${escapeHTML(
                vendor.businessName ||
                vendor.storeName ||
                vendor.name ||
                "Vendor"
            )}
        </h2>


        <p>
            Owner:
            ${escapeHTML(
                vendor.ownerName ||
                vendor.name ||
                "—"
            )}
        </p>


        <p>
            Business Type:
            ${escapeHTML(
                vendor.businessType ||
                vendor.category ||
                "—"
            )}
        </p>


        <p>
            Phone:
            ${escapeHTML(
                vendor.phone ||
                vendor.phoneNumber ||
                "—"
            )}
        </p>


        <p>
            Email:
            ${escapeHTML(
                vendor.email ||
                "—"
            )}
        </p>


        <p>
            Status:
            ${escapeHTML(
                vendor.status ||
                "PENDING"
            )}
        </p>

    `;


    openModal();

}


function showProductModal(
    product
) {

    const vendorPrice =
        Number(
            product.vendorPrice ??
            product.price ??
            0
        );


    const fee =
        calculatePlatformFee(
            vendorPrice
        );


    const customerPrice =
        Number(
            product.customerPrice ??
            vendorPrice + fee
        );


    modalContent.innerHTML = `

        <h2>
            ${escapeHTML(
                product.name ||
                product.productName ||
                "Product"
            )}
        </h2>


        <p>
            Vendor:
            ${escapeHTML(
                product.vendorName ||
                "—"
            )}
        </p>


        <p>
            Category:
            ${escapeHTML(
                product.category ||
                "—"
            )}
        </p>


        <p>
            Vendor Price:
            ₦${formatMoney(
                vendorPrice
            )}
        </p>


        <p>
            Platform Fee (5%):
            ₦${formatMoney(
                fee
            )}
        </p>


        <p>
            Customer Price:
            ₦${formatMoney(
                customerPrice
            )}
        </p>


        <p>
            Stock:
            ${Number(
                product.stock || 0
            )}
        </p>


        <p>
            Status:
            ${escapeHTML(
                product.status ||
                "PENDING"
            )}
        </p>

    `;


    openModal();

}


function showOrderModal(
    order
) {

    const total =
        Number(
            order.totalAmount ??
            order.customerTotal ??
            order.amount ??
            0
        );


    const fee =
        Number(
            order.platformFee ??
            total * 5 / 105
        );


    const vendorAmount =
        Number(
            order.vendorAmount ??
            total - fee
        );


    modalContent.innerHTML = `

        <h2>
            Marketplace Order
        </h2>


        <p>
            Order:
            ${escapeHTML(
                order.orderNumber ||
                order.orderReference ||
                order.id
            )}
        </p>


        <p>
            Customer:
            ${escapeHTML(
                order.customerName ||
                "—"
            )}
        </p>


        <p>
            Vendor:
            ${escapeHTML(
                order.vendorName ||
                "—"
            )}
        </p>


        <p>
            Customer Paid:
            ₦${formatMoney(
                total
            )}
        </p>


        <p>
            Vendor Amount:
            ₦${formatMoney(
                vendorAmount
            )}
        </p>


        <p>
            Dreypella Platform:
            ₦${formatMoney(
                fee
            )}
        </p>


        <p>
            Status:
            ${escapeHTML(
                order.status ||
                "PENDING"
            )}
        </p>

    `;


    openModal();

}


function openModal() {

    managementModal.classList.add(
        "active"
    );

}


function closeManagementModal() {

    managementModal.classList.remove(
        "active"
    );

}


closeModal.addEventListener(
    "click",
    closeManagementModal
);


managementModal.addEventListener(
    "click",
    function(event) {

        if (
            event.target ===
            managementModal
        ) {

            closeManagementModal();

        }

    }
);


/*
    =========================================
    LOGOUT
    =========================================
*/


document
    .getElementById(
        "logoutButton"
    )
    .addEventListener(
        "click",
        async function() {

            try {

                await auth.signOut();

                window.location.href =
                    "admin-login.html";

            }
            catch(error) {

                console.error(
                    error
                );

            }

        }
    );


/*
    =========================================
    5% PLATFORM FEE
    =========================================
*/


function calculatePlatformFee(
    vendorPrice
) {

    return (
        Number(vendorPrice || 0) *
        PLATFORM_FEE_PERCENT /
        100
    );

}


/*
    =========================================
    HELPERS
    =========================================
*/


function normalizeStatus(
    status
) {

    return String(
        status ||
        ""
    )
        .trim()
        .toUpperCase()
        .replace(
            /[\s-]+/g,
            "_"
        );

}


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


function emptyMessage(
    message
) {

    return `

        <div class="loading">

            ${escapeHTML(
                message
            )}

        </div>

    `;

}


function errorMessage(
    message
) {

    return `

        <div class="loading">

            ${escapeHTML(
                message
            )}

        </div>

    `;

}