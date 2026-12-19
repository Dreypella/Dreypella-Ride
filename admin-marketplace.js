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

const marketplaceSlideshowList =
    document.getElementById("marketplaceSlideshowList");

const deliveryQuoteList = document.getElementById("deliveryQuoteList");
const dispatchJobList = document.getElementById("dispatchJobList");
const deliverySettlementList = document.getElementById("deliverySettlementList");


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

let categoriesCache = [];
let deliveryJobsCache = [];
let deliverySettlementsCache = [];


/*
    =========================================
    ADMIN AUTHENTICATION
    =========================================
*/


auth.onAuthStateChanged(async function(user) {
    if (!user) {
        window.location.replace("login.html?returnUrl=admin-marketplace.html");
        return;
    }

    try {
        const profile = await db.collection("users").doc(user.uid).get();
        const role = profile.exists ? profile.data().role : "";
        if (!["ADMIN", "SUPER_ADMIN"].includes(role)) {
            await auth.signOut();
            window.location.replace("login.html");
            return;
        }
        initializeAdminMarketplace();
    } catch (error) {
        console.error("Admin verification error:", error);
        await auth.signOut();
        window.location.replace("login.html");
    }
});


/*
    =========================================
    INITIALIZE
    =========================================
*/


function initializeAdminMarketplace() {

    loadVendors();

    loadProducts();

    loadOrders();

    loadDeliveryOperations();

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


async function updateVendorStatus(
    vendorId,
    status
) {

    try {

        await db
            .collection("vendors")
            .doc(vendorId)
            .update({

                status:
                    status,

                updatedAt:
                    firebase.firestore
                        .FieldValue
                        .serverTimestamp()

            });


    }
    catch(error) {

        console.error(
            "Vendor status error:",
            error
        );


        alert(
            "Unable to update vendor."
        );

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
                renderMarketplaceSlideshow();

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
                        product.stock || 0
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
                    product.stock || 0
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
                        status === "APPROVED"
                        ?
                        `
                        <button
                            class="action-button ${product.marketplaceSlideEnabled === true ? "reject" : "approve"}"
                            data-action="${product.marketplaceSlideEnabled === true ? "remove-marketplace-slide" : "feature-marketplace-slide"}"
                            data-id="${product.id}"
                        >
                            ${product.marketplaceSlideEnabled === true ? "REMOVE FROM SLIDESHOW" : "FEATURE IN SLIDESHOW"}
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
                            data-action="reject-product"
                            data-id="${product.id}"
                        >
                            REJECT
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
    ADMIN MARKETPLACE SLIDESHOW CONTROL
    =========================================
*/

function getFeaturedMarketplaceProducts() {
    return productsCache
        .filter(product =>
            normalizeStatus(product.status) === "APPROVED" &&
            product.marketplaceSlideEnabled === true &&
            product.isActive !== false &&
            product.isDeleted !== true &&
            Number(product.stockQuantity ?? product.stock ?? 0) > 0
        )
        .sort((a, b) =>
            Number(a.marketplaceSlideOrder || 0) - Number(b.marketplaceSlideOrder || 0)
        );
}

function renderMarketplaceSlideshow() {
    if (!marketplaceSlideshowList) return;
    const featured = getFeaturedMarketplaceProducts();
    if (!featured.length) {
        marketplaceSlideshowList.innerHTML = emptyMessage(
            "No products are featured yet. Open Products, approve a product, then choose FEATURE IN SLIDESHOW."
        );
        return;
    }

    marketplaceSlideshowList.innerHTML = "";
    featured.forEach((product, index) => {
        const card = document.createElement("article");
        card.className = "slideshow-admin-card";
        const image = product.imageUrl || product.image || "";
        card.innerHTML = `
            <div class="slideshow-admin-image">${image ? '<img src="' + escapeHTML(image) + '" alt="">' : '<span>🛍️</span>'}</div>
            <div class="slideshow-admin-copy">
                <strong>${escapeHTML(product.name || product.productName || "Marketplace product")}</strong>
                <span>${escapeHTML(product.vendorName || "Vendor product")}</span>
                <small>Display position ${index + 1} · ${escapeHTML(product.category || "General")}</small>
            </div>
            <div class="slideshow-admin-actions">
                <button type="button" class="action-button view" data-action="move-slide-up" data-id="${product.id}" ${index === 0 ? "disabled" : ""} aria-label="Move up">↑</button>
                <button type="button" class="action-button view" data-action="move-slide-down" data-id="${product.id}" ${index === featured.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>
                <button type="button" class="action-button reject" data-action="remove-marketplace-slide" data-id="${product.id}">REMOVE</button>
            </div>
        `;
        marketplaceSlideshowList.appendChild(card);
    });
}

async function moveMarketplaceSlide(productId, direction) {
    const featured = getFeaturedMarketplaceProducts();
    const index = featured.findIndex(product => product.id === productId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= featured.length) return;

    const current = featured[index];
    const target = featured[targetIndex];
    const batch = db.batch();
    batch.update(db.collection("products").doc(current.id), {
        marketplaceSlideOrder: Number(target.marketplaceSlideOrder || targetIndex + 1),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    batch.update(db.collection("products").doc(target.id), {
        marketplaceSlideOrder: Number(current.marketplaceSlideOrder || index + 1),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    try {
        await batch.commit();
    } catch (error) {
        console.error("Marketplace slideshow ordering failed:", error);
        alert("Unable to change slideshow order. Please try again.");
    }
}

/*
    =========================================
    PRODUCT ACTIONS
    =========================================
*/


async function updateProductStatus(
    productId,
    status
) {

    try {

        const product =
            productsCache.find(
                function(item) {

                    return (
                        item.id ===
                        productId
                    );

                }
            );


        const updates = {

            status:
                status,

            ...(status === "APPROVED" ? { marketplaceSlideEnabled: firebase.firestore.FieldValue.delete() } : {}),
            ...(status === "REJECTED" ? { marketplaceSlideEnabled: false } : {}),


            updatedAt:
                firebase.firestore
                    .FieldValue
                    .serverTimestamp()

        };


        /*
            When product is approved,
            automatically preserve the
            5% pricing structure.
        */


        if (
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


            updates.platformFeePercent =
                PLATFORM_FEE_PERCENT;


            updates.platformFee =
                fee;


            updates.customerPrice =
                vendorPrice + fee;

        }


        await db
            .collection("products")
            .doc(productId)
            .update(
                updates
            );

    }
    catch(error) {

        console.error(
            "Product status error:",
            error
        );


        alert(
            "Unable to update product."
        );

    }

}


async function setMarketplaceSlide(productId, enabled) {
    const product = productsCache.find(item => item.id === productId);
    if (!product || normalizeStatus(product.status || "PENDING") !== "APPROVED") {
        alert("Only approved products can be featured in the Marketplace slideshow.");
        return;
    }
    try {
        const updates = {
            marketplaceSlideEnabled: enabled,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        if (enabled) {
            const current = getFeaturedMarketplaceProducts();
            updates.marketplaceSlideOrder = current.length
                ? Math.max(...current.map(item => Number(item.marketplaceSlideOrder || 0))) + 1
                : 1;
        } else {
            updates.marketplaceSlideOrder = firebase.firestore.FieldValue.delete();
        }
        await db.collection("products").doc(productId).update(updates);
    } catch (error) {
        console.error("Marketplace slideshow update failed:", error);
        alert("Unable to update the Marketplace slideshow.");
    }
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

                renderDeliveryOperations();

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

            const customerTotal =
                Number(
                    order.total ??
                    order.totalAmount ??
                    order.customerTotal ??
                    order.amount ??
                    order.productTotalBeforeDelivery ??
                    order.subtotal ??
                    0
                );


            /*
                Prefer the stored platform
                fee created by checkout.

                Fallback calculates 5%.
            */


            const fee =
                Number(
                    order.platformFee ??
                    (
                        customerTotal *
                        (
                            PLATFORM_FEE_PERCENT /
                            105
                        )
                    )
                );


            const vendorAmount =
                Number(
                    order.vendorAmount ??
                    (
                        customerTotal -
                        fee
                    )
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


                    <p>

                        Customer Paid:

                        <strong>
                            ₦${formatMoney(
                                customerTotal
                            )}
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

                </div>

            `;


            orderList.appendChild(
                card
            );

        }
    );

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
    DELIVERY, DISPATCH & SETTLEMENT MONITORING
    =========================================
*/

function loadDeliveryOperations() {
    db.collection("marketplaceDeliveryJobs").onSnapshot(snapshot => {
        deliveryJobsCache = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderDeliveryOperations();
    }, error => {
        console.error("Marketplace delivery jobs loading failed:", error);
        if (dispatchJobList) dispatchJobList.innerHTML = errorMessage("Unable to load dispatch jobs.");
    });

    db.collection("marketplaceDeliverySettlements").onSnapshot(snapshot => {
        deliverySettlementsCache = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        renderDeliveryOperations();
    }, error => {
        console.error("Marketplace delivery settlements loading failed:", error);
        if (deliverySettlementList) deliverySettlementList.innerHTML = errorMessage("Unable to load delivery settlements.");
    });
}

function renderDeliveryOperations() {
    if (!deliveryQuoteList || !dispatchJobList || !deliverySettlementList) return;

    const quoteOrders = ordersCache.filter(order => {
        const quoteStatus = String(order.deliveryQuoteStatus || "").toUpperCase();
        return [
            "READY_FOR_QUOTE",
            "PENDING_CUSTOMER_ACCEPTANCE",
            "ACCEPTED",
            "EXPIRED",
            "BLOCKED_VENDOR_UNAVAILABLE"
        ].includes(quoteStatus) || order.orderStatus === "AWAITING_DELIVERY_QUOTE";
    });

    deliveryQuoteList.innerHTML = quoteOrders.length ? quoteOrders.map(order => {
        const quoteStatus = String(order.deliveryQuoteStatus || "").toUpperCase();
        const canIssueQuote = quoteStatus === "READY_FOR_QUOTE" || order.orderStatus === "AWAITING_DELIVERY_QUOTE";
        if (!canIssueQuote) {
            return `
                <article class="delivery-quote-card">
                    <h4>${escapeHTML(order.orderReference || order.id)}</h4>
                    <p>Customer: ${escapeHTML(order.customerName || "Customer")} · Vendors: ${escapeHTML((order.vendorNames || []).join(", ") || order.vendorName || "—")}</p>
                    <p>Quote status: <strong>${escapeHTML(quoteStatus || "—")}</strong></p>
                    <p>Delivery fee: ₦${formatMoney(order.deliveryFee || 0)} · Customer total: ₦${formatMoney(order.total || order.productTotalBeforeDelivery || 0)}</p>
                    <p>Payment status: ${escapeHTML(order.paymentStatus || "—")}</p>
                </article>
            `;
        }

        return `
            <article class="delivery-quote-card" data-order-id="${escapeHTML(order.id)}">
                <h4>${escapeHTML(order.orderReference || order.id)}</h4>
                <p>Customer: ${escapeHTML(order.customerName || "Customer")} · Vendors: ${escapeHTML((order.vendorNames || []).join(", ") || order.vendorName || "—")}</p>
                <p>Products subtotal: ₦${formatMoney(order.productTotalBeforeDelivery || order.subtotal || 0)}</p>
                <label>Fulfilment method
                    <select data-quote-method>
                        <option value="MANUAL">Manual confirmed quote</option>
                        <option value="DIRECT">Route-based direct delivery</option>
                    </select>
                </label>
                <label>Delivery fee (required for manual quotes)
                    <input type="number" min="1" step="1" data-quote-fee placeholder="Enter confirmed fee">
                </label>
                <label>Delivery partner ID (required for direct route quotes)
                    <input type="text" data-quote-partner placeholder="Partner account ID">
                </label>
                <label>Quote notes and fulfilment arrangement
                    <textarea data-quote-notes rows="2" placeholder="Record the delivery arrangement and fee basis"></textarea>
                </label>
                <button type="button" data-action="issue-delivery-quote" data-id="${escapeHTML(order.id)}">ISSUE CUSTOMER QUOTE</button>
            </article>
        `;
    }).join("") : emptyMessage("No orders are currently in the delivery quote pipeline.");

    const dispatchJobs = deliveryJobsCache.filter(job =>
        ["AWAITING_PARTNER_ASSIGNMENT", "PARTNER_ASSIGNED", "IN_TRANSIT", "AWAITING_HUB_INTAKE"].includes(String(job.status || "").toUpperCase())
    );
    dispatchJobList.innerHTML = dispatchJobs.length ? dispatchJobs.map(job => `
        <article class="dispatch-job-card" data-job-id="${escapeHTML(job.id)}">
            <h4>${escapeHTML(job.orderReference || job.id)}</h4>
            <p>Status: <strong>${escapeHTML(job.status || "—")}</strong></p>
            <p>Customer: ${escapeHTML(job.customerId || "—")} · Vendors: ${escapeHTML((job.vendorNames || []).join(", ") || "—")}</p>
            ${String(job.status).toUpperCase() === "AWAITING_PARTNER_ASSIGNMENT" ? `
                <label>Delivery partner account ID
                    <input type="text" data-dispatch-partner value="${escapeHTML(job.partnerId || "")}" placeholder="Partner account ID">
                </label>
                <button type="button" data-action="assign-marketplace-partner" data-id="${escapeHTML(job.id)}">ASSIGN DELIVERY PARTNER</button>
            ` : `<p>Assigned partner: ${escapeHTML(job.assignedPartnerName || job.assignedPartnerId || "Not assigned")}</p>`}
        </article>
    `).join("") : emptyMessage("No active Marketplace delivery jobs.");

    deliverySettlementList.innerHTML = deliverySettlementsCache.length ? deliverySettlementsCache
        .slice()
        .sort((a, b) => getDeliveryTimestampValue(b.createdAt) - getDeliveryTimestampValue(a.createdAt))
        .map(settlement => `
            <article class="delivery-settlement-card">
                <h4>${escapeHTML(settlement.orderReference || settlement.orderId || settlement.id)}</h4>
                <p>Status: <strong>${escapeHTML(settlement.status || "RECORDED")}</strong></p>
                <p>Partner earnings: ₦${formatMoney(settlement.partnerEarnings || 0)}</p>
                <p>Marketplace commission: ₦${formatMoney(settlement.marketplaceCommission || 0)}</p>
                <p>Delivery platform share: ₦${formatMoney(settlement.deliveryPlatformEarnings || 0)}</p>
                <p>Total platform earnings: ₦${formatMoney(settlement.platformEarnings || 0)}</p>
                <p>First-mile cost: ₦${formatMoney(settlement.firstMileCost || 0)}</p>
            </article>
        `).join("") : emptyMessage("No completed delivery settlements have been recorded yet.");
}


async function issueMarketplaceDeliveryQuote(orderId, card) {
    const method = card.querySelector("[data-quote-method]").value;
    const notes = card.querySelector("[data-quote-notes]").value.trim();
    const feeValue = card.querySelector("[data-quote-fee]").value.trim();
    const partnerId = card.querySelector("[data-quote-partner]").value.trim();
    if (!notes) throw new Error("Add the confirmed delivery arrangement and quote notes.");
    const payload = { orderId, fulfilmentMethod: method, notes };
    if (method === "MANUAL") {
        const fee = Number(feeValue);
        if (!Number.isFinite(fee) || fee <= 0) throw new Error("Enter a valid confirmed delivery fee.");
        payload.deliveryFee = fee;
    } else {
        if (!partnerId) throw new Error("Enter the available delivery partner account ID for a direct route quote.");
        payload.partnerId = partnerId;
    }
    const issueQuote = firebase.functions().httpsCallable("createMarketplaceDeliveryQuote");
    return issueQuote(payload);
}

async function assignMarketplaceDeliveryJob(jobId, card) {
    const partnerId = card.querySelector("[data-dispatch-partner]").value.trim();
    if (!partnerId) throw new Error("Enter the delivery partner account ID.");
    const assign = firebase.functions().httpsCallable("assignMarketplaceDeliveryPartner");
    return assign({ jobId, partnerId });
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


        if (
            action ===
            "approve-product"
        ) {

            await updateProductStatus(
                id,
                "APPROVED"
            );

        }


        if (action === "feature-marketplace-slide") {
            await setMarketplaceSlide(id, true);
        }

        if (action === "remove-marketplace-slide") {
            await setMarketplaceSlide(id, false);
        }

        if (action === "move-slide-up") {
            await moveMarketplaceSlide(id, -1);
        }

        if (action === "move-slide-down") {
            await moveMarketplaceSlide(id, 1);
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


document.addEventListener("click", async function(event) {
    const quoteButton = event.target.closest('[data-action="issue-delivery-quote"]');
    if (quoteButton) {
        const card = quoteButton.closest(".delivery-quote-card");
        quoteButton.disabled = true;
        try {
            const result = await issueMarketplaceDeliveryQuote(quoteButton.dataset.id, card);
            alert("Delivery quote issued. Customer total: ₦" + formatMoney(result.data?.total || 0));
        } catch (error) {
            console.error("Marketplace delivery quote failed:", error);
            alert(error.message || "Unable to issue the delivery quote.");
            quoteButton.disabled = false;
        }
        return;
    }

    const assignButton = event.target.closest('[data-action="assign-marketplace-partner"]');
    if (assignButton) {
        const card = assignButton.closest(".dispatch-job-card");
        assignButton.disabled = true;
        try {
            await assignMarketplaceDeliveryJob(assignButton.dataset.id, card);
            alert("Delivery partner assigned successfully.");
        } catch (error) {
            console.error("Marketplace dispatch assignment failed:", error);
            alert(error.message || "Unable to assign the delivery partner.");
            assignButton.disabled = false;
        }
    }
});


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
                    "login.html";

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


function getDeliveryTimestampValue(value) {
    if (value && typeof value.toMillis === "function") return value.toMillis();
    const parsed = Date.parse(value || "");
    return Number.isFinite(parsed) ? parsed : 0;
}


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