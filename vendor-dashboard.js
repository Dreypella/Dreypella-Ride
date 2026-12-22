/*
====================================================
 DREYPELLA RIDE
 VENDOR DASHBOARD
====================================================

 Firebase collections expected:

 vendors
 products
 orders

 Vendor document example:

 vendors/{vendorId}

 {
     userId: "...",
     storeName: "...",
     email: "...",
     phone: "...",
     category: "...",
     status: "APPROVED",
     createdAt: ...
 }

 Product example:

 products/{productId}

 {
     vendorId: "...",
     name: "...",
     category: "...",
     price: 10000,
     customerPrice: 10500,
     platformFee: 500,
     platformFeeRate: 0.05,
     active: true,
     imageUrl: "...",
     createdAt: ...
 }

 Order example:

 orders/{orderId}

 {
     vendorId: "...",
     customerId: "...",
     totalAmount: 10500,
     vendorAmount: 10000,
     platformFee: 500,
     status: "PENDING",
     createdAt: ...
 }

====================================================
*/


/* =========================================
   FIREBASE
========================================= */

const auth =
    firebase.auth();

const db =
    firebase.firestore();


/* =========================================
   ELEMENTS
========================================= */

const vendorAvatar =
    document.getElementById(
        "vendorAvatar"
    );

const sidebarVendorName =
    document.getElementById(
        "sidebarVendorName"
    );

const storeName =
    document.getElementById(
        "storeName"
    );

const vendorEmail =
    document.getElementById(
        "vendorEmail"
    );

const storeStatus =
    document.getElementById(
        "storeStatus"
    );

const totalProducts =
    document.getElementById(
        "totalProducts"
    );

const activeProducts =
    document.getElementById(
        "activeProducts"
    );

const totalOrders =
    document.getElementById(
        "totalOrders"
    );

const completedOrders =
    document.getElementById(
        "completedOrders"
    );

const grossSales =
    document.getElementById(
        "grossSales"
    );

const platformFees =
    document.getElementById(
        "platformFees"
    );

const netRevenue =
    document.getElementById(
        "netRevenue"
    );

const displayNetRevenue =
    document.getElementById(
        "displayNetRevenue"
    );

const recentOrders =
    document.getElementById(
        "recentOrders"
    );

const recentProducts =
    document.getElementById(
        "recentProducts"
    );

const dashboardMessage =
    document.getElementById(
        "dashboardMessage"
    );

const logoutButton =
    document.getElementById(
        "logoutButton"
    );

const menuButton =
    document.getElementById(
        "menuButton"
    );

const sidebar =
    document.getElementById(
        "sidebar"
    );


/* =========================================
   VARIABLES
========================================= */

let currentVendor =
    null;

let vendorId =
    null;

let unsubscribeVendor =
    null;

let unsubscribeProducts =
    null;

let unsubscribeOrders =
    null;


/* =========================================
   START
========================================= */

auth.onAuthStateChanged(
    async function(user) {

        if (!user) {

            window.location.href =
                "login.html";

            return;

        }


        vendorId = user.uid;

        try {
            const profileSnapshot = await db.collection("users").doc(user.uid).get();
            if (!profileSnapshot.exists || profileSnapshot.data().role !== "VENDOR") {
                window.location.replace("customer-dashboard.html");
                return;
            }

            const approved = await loadVendor(user);
            if (!approved) return;
            setupVendorStoreShare(user);
            startVendorNotificationBadge(user);

            startProductListener();
            startOrderListener();

        }
        catch(error) {

            console.error(
                "Vendor dashboard error:",
                error
            );


            showDashboardMessage(
                "Unable to load your vendor dashboard.",
                "error"
            );

        }

    }
);


/* =========================================
   LOAD VENDOR
========================================= */

async function loadVendor(user) {

    /*
        First try vendors/{uid}
    */

    const vendorDocument =
        await db
            .collection("vendors")
            .doc(user.uid)
            .get();


    if (!vendorDocument.exists) {
        showDashboardMessage("Your vendor application was not found. Please register as a vendor to continue.", "error");
        return false;
    }

    currentVendor = vendorDocument.data();
    renderVendor(user);

    const status = String(currentVendor.status || currentVendor.applicationStatus || "PENDING").toUpperCase();
    if (status !== "APPROVED" && status !== "ACTIVE") {
        const message = status === "REJECTED"
            ? "Your vendor application was not approved. Please contact Dreypella Support if you need help."
            : "Your vendor application is awaiting administrator approval. You can complete your store details while you wait.";
        showDashboardMessage(message, "warning");
        document.querySelectorAll('a.add-product-button, a[href="vendor-products.html"], a[href="vendor-orders.html"], a[href="vendor-wallet.html"]').forEach(link => link.hidden = true);
        return false;
    }
    return true;
}


/* =========================================
   RENDER VENDOR
========================================= */

function renderVendor(user) {

    const name =
        currentVendor.storeName ||
        currentVendor.businessName ||
        currentVendor.vendorName ||
        user.displayName ||
        "Dreypella Vendor";


    const email =
        currentVendor.email ||
        user.email ||
        "Vendor account";


    storeName.textContent =
        name;


    sidebarVendorName.textContent =
        name;


    vendorEmail.textContent =
        email;


    vendorAvatar.textContent =
        getInitial(
            name
        );


    const status =
        String(currentVendor.status || currentVendor.applicationStatus || "PENDING").toUpperCase();


    storeStatus.textContent =
        status;


    if (
        status === "APPROVED" ||
        status === "ACTIVE"
    ) {

        storeStatus.style.background =
            "#E8F7EE";

        storeStatus.style.color =
            "#16803C";

    }
    else {

        storeStatus.style.background =
            "#FFF7D6";

        storeStatus.style.color =
            "#8A6A00";

    }

}


/* =========================================
   PRODUCT LISTENER
========================================= */

function startProductListener() {

    unsubscribeProducts =
        db
            .collection("products")
            .where(
                "vendorId",
                "==",
                vendorId
            )
            .onSnapshot(

                function(snapshot) {

                    const products =
                        [];


                    snapshot.forEach(
                        function(doc) {

                            products.push({

                                id:
                                    doc.id,

                                ...doc.data()

                            });

                        }
                    );


                    updateProductStatistics(
                        products
                    );


                    renderRecentProducts(
                        products
                    );

                },

                function(error) {

                    console.error(
                        "Product listener error:",
                        error
                    );


                    /*
                        If the collection doesn't
                        exist yet, keep dashboard
                        usable.
                    */

                    totalProducts.textContent =
                        "0";

                    activeProducts.textContent =
                        "0";

                }

            );

}


/* =========================================
   PRODUCT STATISTICS
========================================= */

function updateProductStatistics(
    products
) {

    totalProducts.textContent =
        products.length;


    const active =
        products.filter(
            function(product) {

                return (
                    product.active === true ||
                    product.status === "ACTIVE" ||
                    product.status === "APPROVED"
                );

            }
        );


    activeProducts.textContent =
        active.length;

}


/* =========================================
   RECENT PRODUCTS
========================================= */

function renderRecentProducts(
    products
) {

    recentProducts.innerHTML =
        "";


    if (
        products.length === 0
    ) {

        recentProducts.innerHTML = `

            <div class="empty-state">

                You have not uploaded
                any products yet.

            </div>

        `;

        return;

    }


    const sortedProducts =
        products.sort(
            function(a,b) {

                return getMillis(
                    b.createdAt
                )
                -
                getMillis(
                    a.createdAt
                );

            }
        );


    sortedProducts
        .slice(0,4)
        .forEach(
            function(product) {

                recentProducts.appendChild(
                    createProductCard(
                        product
                    )
                );

            }
        );

}


/* =========================================
   PRODUCT CARD
========================================= */

function createProductCard(
    product
) {

    const card =
        document.createElement(
            "div"
        );


    card.className =
        "product-card";


    const image =
        product.imageUrl ||
        product.image ||
        product.images?.[0] ||
        "";


    const imageHTML =
        image
            ? `
                <img
                    class="product-image"
                    src="${escapeHTML(image)}"
                    alt="${escapeHTML(product.name || "Product")}"
                >
              `
            : `
                <div class="product-image"></div>
              `;


    const price =
        Number(
            product.price || 0
        );


    card.innerHTML = `

        ${imageHTML}

        <div class="product-card-body">

            <h3>
                ${escapeHTML(
                    product.name ||
                    "Unnamed Product"
                )}
            </h3>

            <span class="product-category">

                ${escapeHTML(
                    product.category ||
                    "Product"
                )}

            </span>

            <div class="product-price">

                ₦${formatMoney(price)}

            </div>

        </div>

    `;


    return card;

}


/* =========================================
   ORDER LISTENER
========================================= */

function startOrderListener() {

    unsubscribeOrders =
        db
            .collection("orders")
            .where(
                "vendorId",
                "==",
                vendorId
            )
            .onSnapshot(

                function(snapshot) {

                    const orders =
                        [];


                    snapshot.forEach(
                        function(doc) {

                            orders.push({

                                id:
                                    doc.id,

                                ...doc.data()

                            });

                        }
                    );


                    updateOrderStatistics(
                        orders
                    );


                    calculateRevenue(
                        orders
                    );


                    renderRecentOrders(
                        orders
                    );

                },

                function(error) {

                    console.error(
                        "Order listener error:",
                        error
                    );


                    totalOrders.textContent =
                        "0";

                    completedOrders.textContent =
                        "0";


                    calculateRevenue(
                        []
                    );

                }

            );

}


/* =========================================
   ORDER STATISTICS
========================================= */

function updateOrderStatistics(
    orders
) {

    totalOrders.textContent =
        orders.length;


    const completed =
        orders.filter(
            function(order) {

                return [
                    "COMPLETED",
                    "DELIVERED"
                ].includes(
                    String(
                        order.status ||
                        ""
                    ).toUpperCase()
                );

            }
        );


    completedOrders.textContent =
        completed.length;

}


/* =========================================
   REVENUE
========================================= */

function calculateRevenue(
    orders
) {

    let sales =
        0;

    let fees =
        0;

    let earnings =
        0;


    orders.forEach(
        function(order) {

            const status =
                String(
                    order.status ||
                    ""
                ).toUpperCase();


            /*
                Only completed/delivered
                orders count as finalized
                vendor revenue.
            */

            if (
                ![
                    "COMPLETED",
                    "DELIVERED"
                ].includes(status)
            ) {

                return;

            }


            /*
                Customer total.
            */

            const customerTotal =
                Number(
                    order.total ??
                    order.totalAmount ??
                    order.customerTotal ??
                    0
                );


            /*
                Platform fee.

                Prefer the amount saved
                by the order system.

                If missing, calculate 5%
                from vendor amount.
            */

            let fee =
                Number(
                    order.platformFee ||
                    0
                );


            let vendorAmount =
                Number(
                    order.vendorGross ??
                    order.subtotal ??
                    order.vendorAmount ??
                    order.vendorTotal ??
                    0
                );


            if (
                fee <= 0 &&
                vendorAmount > 0
            ) {

                fee =
                    vendorAmount *
                    0.05;

            }


            /*
                If old order records don't
                have vendorAmount, calculate
                the vendor portion from
                customer total.
            */

            if (
                vendorAmount <= 0 &&
                customerTotal > 0
            ) {

                vendorAmount =
                    customerTotal /
                    1.05;

                fee =
                    customerTotal -
                    vendorAmount;

            }


            sales +=
                customerTotal;


            fees +=
                fee;


            earnings +=
                vendorAmount;

        }
    );


    grossSales.textContent =
        "₦" +
        formatMoney(
            sales
        );


    platformFees.textContent =
        "₦" +
        formatMoney(
            fees
        );


    netRevenue.textContent =
        "₦" +
        formatMoney(
            earnings
        );


    displayNetRevenue.textContent =
        "₦" +
        formatMoney(
            earnings
        );

}


/* =========================================
   RECENT ORDERS
========================================= */

function renderRecentOrders(
    orders
) {

    recentOrders.innerHTML =
        "";


    if (
        orders.length === 0
    ) {

        recentOrders.innerHTML = `

            <div class="empty-state">

                No orders yet.

                Your customer orders
                will appear here.

            </div>

        `;

        return;

    }


    const sortedOrders =
        orders.sort(
            function(a,b) {

                return getMillis(
                    b.createdAt
                )
                -
                getMillis(
                    a.createdAt
                );

            }
        );


    sortedOrders
        .slice(0,5)
        .forEach(
            function(order) {

                recentOrders.appendChild(
                    createOrderRow(
                        order
                    )
                );

            }
        );

}


/* =========================================
   ORDER ROW
========================================= */

function createOrderRow(
    order
) {

    const row =
        document.createElement(
            "div"
        );


    row.className =
        "order-row";


    const reference =
        order.orderReference ||
        order.bookingReference ||
        order.id.substring(
            0,
            8
        );


    const customer =
        order.customerName ||
        "Customer";


    const status =
        String(
            order.status ||
            "PENDING"
        ).toUpperCase();


    const amount =
        Number(
            order.vendorAmount ||
            order.vendorTotal ||
            0
        );


    row.innerHTML = `

        <strong>

            ${escapeHTML(
                reference
            )}

        </strong>


        <span>

            ${escapeHTML(
                customer
            )}

        </span>


        <strong>

            ₦${formatMoney(
                amount
            )}

        </strong>


        <span
            class="order-status"
        >

            ${escapeHTML(
                status
            )}

        </span>

    `;


    return row;

}


/* =========================================
   MOBILE MENU
========================================= */

if (
    menuButton
) {

    menuButton.addEventListener(
        "click",
        function() {

            sidebar.classList.toggle(
                "open"
            );

        }
    );

}


/* =========================================
   LOGOUT
========================================= */

logoutButton.addEventListener(
    "click",
    async function() {

        try {

            await auth.signOut();


            window.location.href =
                "login.html";

        }
        catch(error) {

            console.error(
                "Logout error:",
                error
            );

        }

    }
);


/* =========================================
   MESSAGE
========================================= */

function showDashboardMessage(
    message,
    type
) {

    dashboardMessage.textContent =
        message;


    dashboardMessage.className =
        "dashboard-message show " +
        type;


    if (type !== "warning") {
        setTimeout(
            function() {
                dashboardMessage.className = "dashboard-message";
            },
            5000
        );
    }

}


/* =========================================
   FORMAT MONEY
========================================= */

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


/* =========================================
   TIMESTAMP
========================================= */

function getMillis(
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


        if (
            timestamp.toDate
        ) {

            return timestamp
                .toDate()
                .getTime();

        }


        return new Date(
            timestamp
        ).getTime();

    }
    catch(error) {

        return 0;

    }

}


/* =========================================
   INITIAL
========================================= */

function getInitial(
    name
) {

    if (!name) {

        return "V";

    }


    return String(
        name
    )
        .trim()
        .charAt(0)
        .toUpperCase();

}


/* =========================================
   HTML SECURITY
========================================= */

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


/* =========================================
   CLEANUP
========================================= */

window.addEventListener(
    "beforeunload",
    function() {

        if (
            unsubscribeVendor
        ) {

            unsubscribeVendor();

        }


        if (
            unsubscribeProducts
        ) {

            unsubscribeProducts();

        }


        if (
            unsubscribeOrders
        ) {

            unsubscribeOrders();

        }
        if (unsubscribeVendorNotifications) unsubscribeVendorNotifications();

    }
);

/* =========================================
   PUBLIC STOREFRONT LINK AND QR
========================================= */
async function setupVendorStoreShare(user) {
    const linkInput = document.getElementById("vendorStorePublicLink");
    const qrHost = document.getElementById("vendorStoreQr");
    const storeLabel = document.getElementById("vendorQrStoreName");
    const message = document.getElementById("vendorStoreShareMessage");
    if (!linkInput || !qrHost || !user || !user.uid) return;

    const say = text => { if (message) message.textContent = text; };
    try {
        const publishStore = firebase.functions().httpsCallable("publishVendorStore");
        await publishStore({});
    } catch (error) {
        console.error("Vendor storefront publishing error:", error);
        say(error.message || "Your public store link could not be activated yet. Please try again later.");
        return;
    }

    const basePath = window.location.href.split("?")[0].replace(/vendor-dashboard\.html$/i, "");
    const publicUrl = new URL("vendor-store.html", basePath);
    publicUrl.searchParams.set("vendorId", user.uid);
    const storeUrl = publicUrl.toString();
    const name = currentVendor?.storeName || currentVendor?.businessName || currentVendor?.vendorName || "Your Dreypella Store";
    linkInput.value = storeUrl;
    if (storeLabel) storeLabel.textContent = name;

    if (window.QRCode) {
        qrHost.replaceChildren();
        new QRCode(qrHost, { text: storeUrl, width: 220, height: 220, colorDark: "#081B5A", colorLight: "#FFFFFF", correctLevel: QRCode.CorrectLevel.H });
    } else {
        qrHost.textContent = "QR generator unavailable. Your store link is ready to share.";
    }

    const copy = async () => {
        try {
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(storeUrl);
            else { linkInput.focus(); linkInput.select(); document.execCommand("copy"); }
            say("Store link copied.");
        } catch (error) { say("Copy was blocked by your browser. Select and copy the link above."); }
    };
    document.getElementById("copyVendorStoreLink")?.addEventListener("click", copy);
    document.getElementById("shareVendorStoreLink")?.addEventListener("click", async () => {
        try {
            if (navigator.share) await navigator.share({ title: name + " on Dreypella", text: "Shop " + name + " on Dreypella Marketplace.", url: storeUrl });
            else await copy();
        } catch (error) {
            if (error.name !== "AbortError") say("Unable to open the share menu. Copy the store link instead.");
        }
    });
    document.getElementById("downloadVendorStoreQr")?.addEventListener("click", () => {
        const canvas = qrHost.querySelector("canvas");
        const image = qrHost.querySelector("img");
        const dataUrl = canvas?.toDataURL("image/png") || image?.src;
        if (!dataUrl) { say("The QR code is not ready yet. Please try again."); return; }
        const anchor = document.createElement("a");
        anchor.href = dataUrl;
        anchor.download = "dreypella-store-qr-" + user.uid.slice(0, 8) + ".png";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        say("QR code download started.");
    });
    document.getElementById("printVendorStoreQr")?.addEventListener("click", () => {
        const canvas = qrHost.querySelector("canvas");
        const image = qrHost.querySelector("img");
        const dataUrl = canvas?.toDataURL("image/png") || image?.src;
        if (!dataUrl) { say("The QR code is not ready yet. Please try again."); return; }
        const printWindow = window.open("", "_blank", "width=700,height=800");
        if (!printWindow) { say("Allow pop-ups to print your QR flyer."); return; }
        const safeName = escapeHTML(name);
        printWindow.document.write("<!doctype html><html><head><title>" + safeName + " | Dreypella</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:48px;color:#081B5A}h1{font-size:30px;margin:0 0 12px}p{color:#555;font-size:17px}.qr{width:320px;height:320px;margin:24px auto}img{width:100%;height:100%}.brand{font-weight:900;letter-spacing:2px;margin-top:30px}</style></head><body><h1>" + safeName + "</h1><p>Scan to shop this store on Dreypella Marketplace</p><div class='qr'><img src='" + dataUrl + "' alt='Store QR code'></div><p>" + escapeHTML(storeUrl) + "</p><div class='brand'>DREYPELLA RIDE · MOVE. DELIVER. SHOP. EARN.</div><script>window.onload=function(){window.print();};<\/script></body></html>");
        printWindow.document.close();
        say("Your printable QR flyer is ready.");
    });
}


/* Vendor order, ride and delivery notification shortcut */
let unsubscribeVendorNotifications = null;
function startVendorNotificationBadge(user) {
    const count = document.getElementById("vendorUnreadCount");
    if (!count) return;
    if (unsubscribeVendorNotifications) unsubscribeVendorNotifications();
    unsubscribeVendorNotifications = db.collection("notifications")
        .where("userId", "==", user.uid)
        .onSnapshot(snapshot => {
            let unread = 0;
            snapshot.forEach(doc => { if (doc.data().read !== true) unread += 1; });
            count.textContent = unread > 99 ? "99+" : String(unread);
            count.setAttribute("aria-label", unread + " unread notifications");
        }, error => {
            console.error("Vendor notification count error:", error);
            count.textContent = "—";
        });
}
