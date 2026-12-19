// =====================================================
// DREYPELLA RIDE
// ADMIN DASHBOARD
// =====================================================


let currentAdmin = null;


// =====================================================
// AUTHENTICATION
// =====================================================

dreypellaAuth.onAuthStateChanged(

    async function (user) {

        if (!user) {

            window.location.href =
                "login.html";

            return;

        }


        try {

            const userDoc =

                await dreypellaDB

                    .collection("users")
                    .doc(user.uid)
                    .get();


            if (!userDoc.exists) {

                await dreypellaAuth.signOut();

                window.location.href =
                    "login.html";

                return;

            }


            const profile =
                userDoc.data();


            if (
                profile.role !== "ADMIN" &&
                profile.role !== "SUPER_ADMIN"
            ) {

                alert(
                    "You do not have administrator access."
                );

                await dreypellaAuth.signOut();

                window.location.href =
                    "login.html";

                return;

            }


            currentAdmin = {

                uid:
                    user.uid,

                ...profile

            };

            console.log("ADMIN PROFILE:", user.uid, profile);


            initializeAdmin();


        } catch (error) {

            console.error("RIDE CREATE ERROR:", error.code, error.message, error);

            alert(
                "Unable to verify administrator account."
            );

            await dreypellaAuth.signOut();

            window.location.href =
                "login.html";

        }

    }

);


// =====================================================
// INITIALIZE
// =====================================================

async function initializeAdmin() {

    setupNavigation();

    setupMobileMenu();

    setupLogout();

    setupSupportModal();


    setupPricing();

    await loadDashboard();

    await loadPricing();


    await loadDeliveries();

    await loadUsers();

    await loadPartners();

    await loadVendors();

    await loadAmbassadors();

    await loadWithdrawals();

    await loadSupport();

    await loadFinance();

}


// =====================================================
// NAVIGATION
// =====================================================

function setupNavigation() {

    const buttons =
        document.querySelectorAll(
            ".nav-item[data-section]"
        );


    buttons.forEach(

        function (button) {

            button.addEventListener(

                "click",

                function () {

                    const section =
                        button.dataset.section;

                    showSection(section);

                }

            );

        }

    );


    document
        .querySelectorAll(
            "[data-section-link]"
        )
        .forEach(

            function (button) {

                button.addEventListener(

                    "click",

                    function () {

                        showSection(
                            button.dataset.sectionLink
                        );

                    }

                );

            }

        );

}


function showSection(sectionId) {

    document
        .querySelectorAll(
            ".admin-section"
        )
        .forEach(

            function (section) {

                section.classList.remove(
                    "active"
                );

            }

        );


    const target =
        document.getElementById(
            sectionId
        );


    if (target) {

        target.classList.add(
            "active"
        );

    }


    document
        .querySelectorAll(
            ".nav-item"
        )
        .forEach(

            function (button) {

                button.classList.toggle(

                    "active",

                    button.dataset.section ===
                    sectionId

                );

            }

        );


    document
        .getElementById(
            "sidebar"
        )
        .classList.remove(
            "open"
        );

}


// =====================================================
// MOBILE MENU
// =====================================================

function setupMobileMenu() {

    const menuButton =
        document.getElementById(
            "menuButton"
        );


    const sidebar =
        document.getElementById(
            "sidebar"
        );


    menuButton.addEventListener(

        "click",

        function () {

            sidebar.classList.toggle(
                "open"
            );

        }

    );

}


// =====================================================
// LOGOUT
// =====================================================

function setupLogout() {

    document
        .getElementById(
            "logoutButton"
        )
        .addEventListener(

            "click",

            async function () {

                await dreypellaAuth
                    .signOut();

                window.location.href =
                    "login.html";

            }

        );

}


// =====================================================
// DASHBOARD
// =====================================================

async function loadDashboard() {

    try {


        const usersSnapshot =

            await dreypellaDB
                .collection("users")
                .get();


        const ridesSnapshot =

            await dreypellaDB
                .collection("rides")
                .get();


        const deliveriesSnapshot =

            await dreypellaDB
                .collection("deliveries")
                .get();


        const vendorsSnapshot =

            await dreypellaDB
                .collection("vendors")
                .get();


        const withdrawalsSnapshot =

            await dreypellaDB
                .collection("withdrawals")
                .where(
                    "status",
                    "==",
                    "PENDING"
                )
                .get();


        const activeTripsSnapshot =

            await dreypellaDB
                .collection("rides")
                .where(
                    "status",
                    "==",
                    "ACTIVE"
                )
                .get();


        setText(
            "totalUsers",
            usersSnapshot.size
        );


        setText(
            "totalRides",
            ridesSnapshot.size
        );


        setText(
            "totalDeliveries",
            deliveriesSnapshot.size
        );


        setText(
            "totalVendors",
            vendorsSnapshot.size
        );


        setText(
            "pendingWithdrawals",
            withdrawalsSnapshot.size
        );


        setText(
            "activeTrips",
            activeTripsSnapshot.size
        );


        renderRecentRides(
            ridesSnapshot
        );


        renderRecentDeliveries(
            deliveriesSnapshot
        );


    } catch (error) {

        console.error(
            "Dashboard error:",
            error
        );

    }

}


// =====================================================
// RECENT RIDES
// =====================================================

function renderRecentRides(
    snapshot
) {

    const container =
        document.getElementById(
            "recentRides"
        );


    if (snapshot.empty) {

        container.innerHTML =
            "<p>No rides yet.</p>";

        return;

    }


    const rides =
        snapshot.docs
            .slice(0, 5)
            .map(
                doc => ({
                    id:
                        doc.id,

                    ...doc.data()
                })
            );


    container.innerHTML =
        rides.map(

            ride => `

                <div class="recent-item">

                    <strong>
                        ${escapeHTML(
                            ride.origin || "Unknown"
                        )}
                        →
                        ${escapeHTML(
                            ride.destination || "Unknown"
                        )}
                    </strong>

                    <span>
                        ${escapeHTML(
                            ride.status || "PENDING"
                        )}
                    </span>

                </div>

            `

        ).join("");

}


// =====================================================
// RECENT DELIVERIES
// =====================================================

function renderRecentDeliveries(
    snapshot
) {

    const container =
        document.getElementById(
            "recentDeliveries"
        );


    if (snapshot.empty) {

        container.innerHTML =
            "<p>No deliveries yet.</p>";

        return;

    }


    const deliveries =
        snapshot.docs
            .slice(0, 5)
            .map(
                doc => ({
                    id:
                        doc.id,

                    ...doc.data()
                })
            );


    container.innerHTML =
        deliveries.map(

            delivery => `

                <div class="recent-item">

                    <strong>
                        Delivery
                    </strong>

                    <span>
                        ${escapeHTML(
                            delivery.status ||
                            "PENDING"
                        )}
                    </span>

                </div>

            `

        ).join("");

}


// =====================================================
// PRICING
// =====================================================

async function loadPricing() {

    try {

        const snapshot =

            await dreypellaDB

                .collection("settings")
                .doc("pricing")
                .get();


        if (!snapshot.exists) {

            return;

        }


        const pricing =
            snapshot.data();


        setInput(
            "walkerDifferencePercentage",
            pricing.walkerDifferencePercentage
        );

        setInput(
            "bicyclistDifferencePercentage",
            pricing.bicyclistDifferencePercentage
        );

        setInput(
            "riderDifferencePercentage",
            pricing.riderDifferencePercentage
        );

        setInput(
            "vehicleDifferencePercentage",
            pricing.vehicleDifferencePercentage
        );


        setInput(
            "baseDeliveryFare",
            pricing.baseDeliveryFare
        );

        setInput(
            "pricePerKm",
            pricing.pricePerKm
        );


        setInput(
            "minimumDeliveryFee",
            pricing.minimumDeliveryFee
        );


        setInput(
            "maximumDeliveryFee",
            pricing.maximumDeliveryFee
        );





        setInput(
            "mediumPackageFee",
            pricing.mediumPackageFee
        );


        setInput(
            "largePackageFee",
            pricing.largePackageFee
        );


        setInput(
            "extraWeightPerKg",
            pricing.extraWeightPerKg
        );


        setInput(
            "partnerPercentage",
            pricing.partnerPercentage
        );


        setInput(
            "platformPercentage",
            pricing.platformPercentage
        );


    } catch (error) {

        console.error(error);

    }

}


function setupPricing() {

    document
        .getElementById(
            "savePricing"
        )
        .addEventListener(

            "click",

            savePricing

        );

}


async function savePricing() {

    const pricing = {

        walkerDifferencePercentage:
            numberInput("walkerDifferencePercentage"),

        bicyclistDifferencePercentage:
            numberInput("bicyclistDifferencePercentage"),

        riderDifferencePercentage:
            numberInput("riderDifferencePercentage"),

        vehicleDifferencePercentage:
            numberInput("vehicleDifferencePercentage"),

        baseDeliveryFare:
            numberInput("baseDeliveryFare"),

        pricePerKm:
            numberInput("pricePerKm"),

        minimumDeliveryFee:
            numberInput("minimumDeliveryFee"),

        maximumDeliveryFee:
            numberInput("maximumDeliveryFee"),



        mediumPackageFee:
            numberInput("mediumPackageFee"),

        largePackageFee:
            numberInput("largePackageFee"),

        extraWeightPerKg:
            numberInput("extraWeightPerKg"),

        partnerPercentage:
            numberInput("partnerPercentage"),

        platformPercentage:
            numberInput("platformPercentage"),

        updatedAt:
            firebase.firestore
                .FieldValue
                .serverTimestamp(),

        updatedBy:
            currentAdmin.uid

    };


    const message =
        document.getElementById(
            "pricingMessage"
        );


    if (
        pricing.partnerPercentage +
        pricing.platformPercentage
        !==
        100
    ) {

        message.textContent =
            "Partner and Platform percentages must equal 100%.";

        message.style.color =
            "#E31B23";

        return;

    }


    const methodPercentages = [
        pricing.walkerDifferencePercentage,
        pricing.bicyclistDifferencePercentage,
        pricing.riderDifferencePercentage,
        pricing.vehicleDifferencePercentage
    ];

    if (
        methodPercentages.some(
            percentage =>
                !Number.isFinite(percentage) ||
                percentage < 0 ||
                percentage > 100
        )
    ) {

        message.textContent =
            "Each delivery method difference must be between 0% and 100%.";

        message.style.color =
            "#E31B23";

        return;

    }


    try {

        const deliveryPricing = {
            walkerDifferencePercentage:
                pricing.walkerDifferencePercentage,
            bicyclistDifferencePercentage:
                pricing.bicyclistDifferencePercentage,
            riderDifferencePercentage:
                pricing.riderDifferencePercentage,
            vehicleDifferencePercentage:
                pricing.vehicleDifferencePercentage,
            baseDeliveryFare:
                pricing.baseDeliveryFare,
            pricePerKm:
                pricing.pricePerKm,
            minimumDeliveryFee:
                pricing.minimumDeliveryFee,
            maximumDeliveryFee:
                pricing.maximumDeliveryFee,
            mediumPackageFee:
                pricing.mediumPackageFee,
            largePackageFee:
                pricing.largePackageFee,
            extraWeightPerKg:
                pricing.extraWeightPerKg,
            updatedAt:
                pricing.updatedAt,
            updatedBy:
                pricing.updatedBy
        };

        const batch =
            dreypellaDB.batch();

        batch.set(
            dreypellaDB
                .collection("settings")
                .doc("pricing"),
            pricing,
            {
                merge:
                    true
            }
        );

        batch.set(
            dreypellaDB
                .collection("settings")
                .doc("deliveryPricing"),
            deliveryPricing,
            {
                merge:
                    true
            }
        );

        await batch.commit();


        await createAuditLog(

            "PRICING_UPDATED",

            "Admin updated delivery pricing."

        );


        message.textContent =
            "Pricing saved successfully.";

        message.style.color =
            "#16803C";


    } catch (error) {

        console.error(error);

        message.textContent =
            "Unable to save pricing.";

        message.style.color =
            "#E31B23";

    }

}


// =====================================================
// LOAD DELIVERIES
// =====================================================

async function loadDeliveries() {

    const container =
        document.getElementById(
            "deliveriesTable"
        );


    try {

        const snapshot =

            await dreypellaDB

                .collection("deliveries")
                .get();


        if (snapshot.empty) {

            container.innerHTML =
                "<p>No deliveries yet.</p>";

            return;

        }


        container.innerHTML = `

            <table class="data-table">

                <thead>

                    <tr>

                        <th>ID</th>
                        <th>Customer</th>
                        <th>Pickup</th>
                        <th>Destination</th>
                        <th>Distance</th>
                        <th>Method</th>
                        <th>Status</th>

                    </tr>

                </thead>

                <tbody>

                    ${snapshot.docs.map(

                        doc => {

                            const data =
                                doc.data();


                            return `

                                <tr>

                                    <td>
                                        ${escapeHTML(doc.id)}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            data.customerName || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            data.pickupAddress || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            data.destinationAddress || ""
                                        )}
                                    </td>

                                    <td>
                                        ${
                                            data.distanceKm || 0
                                        } km
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            data.deliveryMethod || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            data.status || "PENDING"
                                        )}
                                    </td>

                                </tr>

                            `;

                        }

                    ).join("")}

                </tbody>

            </table>

        `;


    } catch (error) {

        console.error(error);

        container.innerHTML =
            "Unable to load deliveries.";

    }

}


// =====================================================
// USERS
// =====================================================

async function loadUsers() {

    const container =
        document.getElementById(
            "usersTable"
        );


    try {

        const snapshot =

            await dreypellaDB
                .collection("users")
                .get();


        if (snapshot.empty) {

            container.innerHTML =
                "<p>No users found.</p>";

            return;

        }


        container.innerHTML = `

            <table class="data-table">

                <thead>

                    <tr>

                        <th>Name</th>
                        <th>Email</th>
                        <th>Phone</th>
                        <th>Role</th>
                        <th>Status</th>

                    </tr>

                </thead>

                <tbody>

                    ${snapshot.docs.map(

                        doc => {

                            const user =
                                doc.data();


                            return `

                                <tr>

                                    <td>
                                        ${escapeHTML(
                                            user.fullName || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            user.email || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            user.phone || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            user.role || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            user.accountStatus || ""
                                        )}
                                    </td>

                                </tr>

                            `;

                        }

                    ).join("")}

                </tbody>

            </table>

        `;


    } catch (error) {

        console.error(error);

        container.innerHTML =
            "Unable to load users.";

    }

}


// =====================================================
// PARTNERS
// =====================================================

async function loadPartners() {

    const container =
        document.getElementById(
            "partnersTable"
        );


    try {

        const snapshot =

            await dreypellaDB

                .collection("users")

                .where(
                    "role",
                    "in",
                    [
                        "WALKER",
                        "RIDER",
                        "DRIVER"
                    ]
                )

                .get();


        if (snapshot.empty) {

            container.innerHTML =
                "<p>No partners found.</p>";

            return;

        }


        container.innerHTML = `

            <table class="data-table">

                <thead>

                    <tr>

                        <th>Name</th>
                        <th>Phone</th>
                        <th>Role</th>
                        <th>Verification</th>
                        <th>Status</th>

                    </tr>

                </thead>

                <tbody>

                    ${snapshot.docs.map(

                        doc => {

                            const partner =
                                doc.data();


                            return `

                                <tr>

                                    <td>
                                        ${escapeHTML(
                                            partner.fullName || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            partner.phone || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            partner.role || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            partner.verificationStatus || "PENDING"
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            partner.accountStatus || ""
                                        )}
                                    </td>

                                </tr>

                            `;

                        }

                    ).join("")}

                </tbody>

            </table>

        `;


    } catch (error) {

        console.error(error);

        container.innerHTML =
            "Unable to load partners.";

    }

}


// =====================================================
// COMMUNITY AMBASSADORS
// =====================================================

async function loadAmbassadors() {
    const container = document.getElementById("ambassadorsTable");
    if (!container) return;

    try {
        const [usersSnapshot, referralsSnapshot] = await Promise.all([
            dreypellaDB.collection("users").where("role", "==", "AMBASSADOR").get(),
            dreypellaDB.collection("referrals").get()
        ]);

        if (usersSnapshot.empty) {
            container.innerHTML = "<p>No community ambassadors have registered yet.</p>";
            return;
        }

        const referralCounts = {};
        referralsSnapshot.docs.forEach(doc => {
            const referral = doc.data();
            const referrerId = referral.referrerUserId;
            if (!referrerId) return;
            referralCounts[referrerId] = (referralCounts[referrerId] || 0) + 1;
        });

        const ambassadors = usersSnapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        })).sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));

        container.innerHTML = `
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>Ambassador</th><th>Email</th><th>Phone</th><th>Referral code</th><th>Sign-ups</th><th>Account</th></tr></thead>
              <tbody>
                ${ambassadors.map(person => `
                  <tr>
                    <td>${escapeHTML(person.name || "—")}</td>
                    <td>${escapeHTML(person.email || "—")}</td>
                    <td>${escapeHTML(person.phone || "—")}</td>
                    <td>${escapeHTML(person.referralCode || "Not issued")}</td>
                    <td>${referralCounts[person.id] || 0}</td>
                    <td>${escapeHTML(person.accountStatus || "ACTIVE")}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `;
    } catch (error) {
        console.error("Ambassador administration error:", error);
        container.innerHTML = "Unable to load ambassador records.";
    }
}


// =====================================================
// VENDORS
// =====================================================

async function loadVendors() {
    const container = document.getElementById("vendorsTable");
    if (!container) return;

    try {
        const snapshot = await dreypellaDB.collection("vendors").get();
        if (snapshot.empty) {
            container.innerHTML = "<p>No vendor applications yet.</p>";
            return;
        }

        const vendors = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        vendors.sort((a, b) => {
            const aPending = String(a.status || a.applicationStatus || "PENDING").toUpperCase() === "PENDING";
            const bPending = String(b.status || b.applicationStatus || "PENDING").toUpperCase() === "PENDING";
            return Number(bPending) - Number(aPending);
        });

        container.innerHTML = `
            <div class="table-scroll">
              <table class="data-table">
                <thead><tr><th>Owner</th><th>Store</th><th>Phone</th><th>Category</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  ${vendors.map(vendor => {
                    const status = String(vendor.status || vendor.applicationStatus || "PENDING").toUpperCase();
                    const pending = status === "PENDING" || status === "PENDING_REVIEW";
                    return `
                      <tr>
                        <td>${escapeHTML(vendor.ownerName || vendor.name || "—")}</td>
                        <td>${escapeHTML(vendor.storeName || vendor.businessName || vendor.shopName || "—")}</td>
                        <td>${escapeHTML(vendor.phone || "—")}</td>
                        <td>${escapeHTML(vendor.category || vendor.businessType || "—")}</td>
                        <td><strong>${escapeHTML(status)}</strong></td>
                        <td>
                          ${pending ? `
                            <button type="button" class="small-button" data-vendor-action="approve" data-vendor-id="${escapeHTML(vendor.id)}">Approve</button>
                            <button type="button" class="small-button" data-vendor-action="reject" data-vendor-id="${escapeHTML(vendor.id)}">Reject</button>
                          ` : `<span>—</span>`}
                        </td>
                      </tr>`;
                  }).join("")}
                </tbody>
              </table>
            </div>
            <p id="vendorReviewMessage" role="status" aria-live="polite"></p>
        `;

        container.querySelectorAll("[data-vendor-action]").forEach(button => {
            button.addEventListener("click", async () => {
                const vendorId = button.dataset.vendorId;
                const action = button.dataset.vendorAction;
                const nextStatus = action === "approve" ? "APPROVED" : "REJECTED";
                if (!vendorId) return;
                if (action === "reject" && !window.confirm("Reject this vendor application?")) return;

                const rowButtons = container.querySelectorAll(`[data-vendor-id="${CSS.escape(vendorId)}"]`);
                rowButtons.forEach(control => control.disabled = true);
                const message = document.getElementById("vendorReviewMessage");

                try {
                    await dreypellaDB.collection("vendors").doc(vendorId).update({
                        status: nextStatus,
                        applicationStatus: nextStatus,
                        reviewedAt: firebase.firestore.FieldValue.serverTimestamp(),
                        reviewedBy: currentAdmin.uid,
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                        ...(nextStatus === "APPROVED" ? { approvedAt: firebase.firestore.FieldValue.serverTimestamp() } : { rejectedAt: firebase.firestore.FieldValue.serverTimestamp() })
                    });
                    if (typeof createAuditLog === "function") {
                        await createAuditLog("VENDOR_" + nextStatus, "Vendor " + vendorId + " application " + nextStatus.toLowerCase() + ".");
                    }
                    await loadVendors();
                    const refreshedMessage = document.getElementById("vendorReviewMessage");
                    if (refreshedMessage) refreshedMessage.textContent = "Vendor application " + nextStatus.toLowerCase() + ".";
                } catch (error) {
                    console.error("Vendor review failed:", error);
                    if (message) message.textContent = error.message || "Unable to update vendor application.";
                    rowButtons.forEach(control => control.disabled = false);
                }
            });
        });
    } catch (error) {
        console.error("Vendor applications error:", error);
        container.innerHTML = "Unable to load vendor applications.";
    }
}


// =====================================================
// WITHDRAWALS
// =====================================================

async function loadWithdrawals() {

    const container =
        document.getElementById(
            "withdrawalsTable"
        );


    try {

        const snapshot =

            await dreypellaDB

                .collection("withdrawals")
                .get();


        if (snapshot.empty) {

            container.innerHTML =
                "<p>No withdrawal requests.</p>";

            return;

        }


        container.innerHTML = `

            <table class="data-table">

                <thead>

                    <tr>

                        <th>User</th>
                        <th>Amount</th>
                        <th>Bank</th>
                        <th>Account</th>
                        <th>Status</th>

                    </tr>

                </thead>

                <tbody>

                    ${snapshot.docs.map(

                        doc => {

                            const item =
                                doc.data();


                            return `

                                <tr>

                                    <td>
                                        ${escapeHTML(
                                            item.userName || item.userId || ""
                                        )}
                                    </td>

                                    <td>
                                        ₦${formatMoney(
                                            item.amount || 0
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            item.bankName || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            item.accountNumber || ""
                                        )}
                                    </td>

                                    <td>
                                        ${escapeHTML(
                                            item.status || "PENDING"
                                        )}
                                    </td>

                                </tr>

                            `;

                        }

                    ).join("")}

                </tbody>

            </table>

        `;


    } catch (error) {

        console.error(error);

        container.innerHTML =
            "Unable to load withdrawals.";

    }

}


// =====================================================
// SUPPORT
// =====================================================

async function loadSupport() {

    const container =
        document.getElementById(
            "supportTable"
        );

    if (!container) {
        return;
    }

    try {

        const snapshot =
            await dreypellaDB
                .collection("supportTickets")
                .get();

        if (snapshot.empty) {

            container.innerHTML =
                "<p>No support tickets.</p>";

            return;

        }

        const tickets = snapshot.docs
            .map(function (doc) {

                return {
                    id: doc.id,
                    ...doc.data()
                };

            })
            .sort(function (a, b) {

                const aTime =
                    a.updatedAt &&
                    a.updatedAt.toMillis
                        ? a.updatedAt.toMillis()
                        : (
                            a.createdAt &&
                            a.createdAt.toMillis
                                ? a.createdAt.toMillis()
                                : 0
                        );

                const bTime =
                    b.updatedAt &&
                    b.updatedAt.toMillis
                        ? b.updatedAt.toMillis()
                        : (
                            b.createdAt &&
                            b.createdAt.toMillis
                                ? b.createdAt.toMillis()
                                : 0
                        );

                return bTime - aTime;

            });

        container.innerHTML = `

            <table class="data-table">

                <thead>

                    <tr>

                        <th>Ticket</th>
                        <th>Subject</th>
                        <th>Category</th>
                        <th>User</th>
                        <th>Status</th>
                        <th>Action</th>

                    </tr>

                </thead>

                <tbody>

                    ${tickets.map(function (ticket) {

                        const status =
                            ticket.status || "OPEN";

                        return `

                            <tr>

                                <td>
                                    ${escapeHTML(ticket.id)}
                                </td>

                                <td>
                                    ${escapeHTML(
                                        ticket.subject || "—"
                                    )}
                                </td>

                                <td>
                                    ${escapeHTML(
                                        ticket.category || "—"
                                    )}
                                </td>

                                <td>
                                    ${escapeHTML(
                                        ticket.userEmail ||
                                        ticket.userId ||
                                        "—"
                                    )}
                                </td>

                                <td>
                                    ${escapeHTML(status)}
                                </td>

                                <td>

                                    <button
                                        type="button"
                                        class="small-button"
                                        onclick="openSupportTicket('${escapeHTML(ticket.id)}')"
                                    >
                                        OPEN
                                    </button>

                                </td>

                            </tr>

                        `;

                    }).join("")}

                </tbody>

            </table>

        `;

    } catch (error) {

        console.error(
            "Support tickets error:",
            error
        );

        container.innerHTML =
            "Unable to load support tickets.";

    }

}


// =====================================================
// OPEN SUPPORT TICKET
// =====================================================

async function openSupportTicket(ticketId) {

    const modal =
        document.getElementById(
            "supportModal"
        );

    const details =
        document.getElementById(
            "supportTicketDetails"
        );

    const messages =
        document.getElementById(
            "supportMessages"
        );

    const ticketInput =
        document.getElementById(
            "supportTicketId"
        );

    const statusSelect =
        document.getElementById(
            "supportStatus"
        );

    if (
        !modal ||
        !details ||
        !messages ||
        !ticketInput ||
        !statusSelect
    ) {
        console.error(
            "Support modal elements are missing."
        );

        return;
    }

    modal.style.display = "flex";

    details.innerHTML =
        "Loading ticket details...";

    messages.innerHTML =
        "Loading conversation...";

    ticketInput.value =
        ticketId;

    try {

        const ticketDoc =
            await dreypellaDB
                .collection("supportTickets")
                .doc(ticketId)
                .get();

        if (!ticketDoc.exists) {

            details.innerHTML =
                "<p>Ticket no longer exists.</p>";

            messages.innerHTML = "";

            return;

        }

        const ticket =
            ticketDoc.data();

        statusSelect.value =
            ticket.status || "OPEN";

        details.innerHTML = `

            <div class="card">

                <strong>
                    ${escapeHTML(
                        ticket.subject || "Support Request"
                    )}
                </strong>

                <p>
                    <strong>Category:</strong>
                    ${escapeHTML(
                        ticket.category || "—"
                    )}
                </p>

                <p>
                    <strong>Customer:</strong>
                    ${escapeHTML(
                        ticket.userEmail ||
                        ticket.userId ||
                        "—"
                    )}
                </p>

                <p>
                    <strong>Status:</strong>
                    ${escapeHTML(
                        ticket.status || "OPEN"
                    )}
                </p>

            </div>

        `;

        await loadSupportMessages(
            ticketId,
            messages
        );

    } catch (error) {

        console.error(
            "Unable to open support ticket:",
            error
        );

        details.innerHTML =
            "<p>Unable to load ticket.</p>";

        messages.innerHTML =
            "<p>Unable to load conversation.</p>";

    }

}


// =====================================================
// LOAD SUPPORT CONVERSATION
// =====================================================

async function loadSupportMessages(
    ticketId,
    container
) {

    try {

        const snapshot =
            await dreypellaDB
                .collection("supportTickets")
                .doc(ticketId)
                .collection("messages")
                .get();

        if (snapshot.empty) {

            container.innerHTML =
                "<p>No messages yet.</p>";

            return;

        }

        const messages =
            snapshot.docs
                .map(function (doc) {

                    return {
                        id: doc.id,
                        ...doc.data()
                    };

                })
                .sort(function (a, b) {

                    const aTime =
                        a.createdAt &&
                        a.createdAt.toMillis
                            ? a.createdAt.toMillis()
                            : 0;

                    const bTime =
                        b.createdAt &&
                        b.createdAt.toMillis
                            ? b.createdAt.toMillis()
                            : 0;

                    return aTime - bTime;

                });

        container.innerHTML =
            messages.map(function (message) {

                const role =
                    String(
                        message.senderRole ||
                        "CUSTOMER"
                    ).toLowerCase();

                let label =
                    "Customer";

                if (role === "bot") {
                    label =
                        "Dreypella Bot";
                }

                if (role === "admin") {
                    label =
                        "Dreypella Support";
                }

                return `

                    <div class="message ${escapeHTML(role)}">

                        <strong>
                            ${escapeHTML(label)}
                        </strong>

                        <p>
                            ${escapeHTML(
                                message.message || ""
                            )}
                        </p>

                    </div>

                `;

            }).join("");

    } catch (error) {

        console.error(
            "Support messages error:",
            error
        );

        container.innerHTML =
            "<p>Unable to load conversation.</p>";

    }

}


// =====================================================
// CLOSE SUPPORT MODAL
// =====================================================

function closeSupportModal() {

    const modal =
        document.getElementById(
            "supportModal"
        );

    if (modal) {

        modal.style.display =
            "none";

    }

}


// =====================================================
// SEND ADMIN SUPPORT REPLY
// =====================================================

async function sendSupportReply() {

    const ticketInput =
        document.getElementById(
            "supportTicketId"
        );

    const replyInput =
        document.getElementById(
            "supportReply"
        );

    const statusSelect =
        document.getElementById(
            "supportStatus"
        );

    const button =
        document.getElementById(
            "supportReplyButton"
        );

    const messageBox =
        document.getElementById(
            "supportReplyMessage"
        );

    if (
        !ticketInput ||
        !replyInput ||
        !statusSelect ||
        !button
    ) {
        return;
    }

    const ticketId =
        ticketInput.value.trim();

    const reply =
        replyInput.value.trim();

    const status =
        statusSelect.value;

    if (!ticketId || !reply) {

        if (messageBox) {

            messageBox.textContent =
                "Please enter a reply.";

        }

        return;

    }

    button.disabled = true;
    button.textContent = "SENDING...";

    if (messageBox) {
        messageBox.textContent = "";
    }

    try {

        const now =
            firebase.firestore.FieldValue
                .serverTimestamp();

        await dreypellaDB
            .collection("supportTickets")
            .doc(ticketId)
            .collection("messages")
            .add({

                senderId:
                    currentAdmin &&
                    currentAdmin.uid
                        ? currentAdmin.uid
                        : "admin",

                senderRole:
                    "ADMIN",

                message:
                    reply,

                createdAt:
                    now

            });

        await dreypellaDB
            .collection("supportTickets")
            .doc(ticketId)
            .update({

                status:
                    status,

                updatedAt:
                    now,

                escalated:
                    status !== "RESOLVED"

            });

        replyInput.value = "";

        if (messageBox) {

            messageBox.textContent =
                "Reply sent successfully.";

        }

        const messages =
            document.getElementById(
                "supportMessages"
            );

        if (messages) {

            await loadSupportMessages(
                ticketId,
                messages
            );

        }

        await loadSupport();

    } catch (error) {

        console.error(
            "Support reply failed:",
            error
        );

        if (messageBox) {

            messageBox.textContent =
                error.message ||
                "Unable to send reply.";

        }

    } finally {

        button.disabled = false;
        button.textContent =
            "SEND REPLY";

    }

}


// =====================================================
// SUPPORT MODAL EVENTS
// =====================================================

function setupSupportModal() {

    const closeButton =
        document.getElementById(
            "closeSupportModal"
        );

    const form =
        document.getElementById(
            "supportReplyForm"
        );

    if (closeButton) {

        closeButton.addEventListener(
            "click",
            closeSupportModal
        );

    }

    if (form) {

        form.addEventListener(
            "submit",
            function (event) {

                event.preventDefault();

                sendSupportReply();

            }
        );

    }

}



// =====================================================
// FINANCE
// =====================================================

async function loadFinance() {

    try {

        const snapshot =

            await dreypellaDB

                .collection(
                    "walletTransactions"
                )

                .get();


        let gross =
            0;

        let partner =
            0;

        let platform =
            0;


        snapshot.docs.forEach(

            doc => {

                const transaction =
                    doc.data();


                gross +=
                    Number(
                        transaction.grossAmount || 0
                    );


                partner +=
                    Number(
                        transaction.partnerAmount || 0
                    );


                platform +=
                    Number(
                        transaction.platformAmount || 0
                    );

            }

        );


        const expensesSnapshot =

            await dreypellaDB

                .collection("expenses")
                .get();


        let expenses =
            0;


        expensesSnapshot.docs.forEach(

            doc => {

                expenses +=
                    Number(
                        doc.data().amount || 0
                    );

            }

        );


        const net =

            platform -

            expenses;


        setText(
            "grossRevenue",
            "₦" + formatMoney(gross)
        );


        setText(
            "partnerPayouts",
            "₦" + formatMoney(partner)
        );


        setText(
            "platformRevenue",
            "₦" + formatMoney(platform)
        );


        setText(
            "expenses",
            "₦" + formatMoney(expenses)
        );


        setText(
            "netRevenue",
            "₦" + formatMoney(net)
        );


    } catch (error) {

        console.error(
            "Finance error:",
            error
        );

    }

}


// =====================================================
// AUDIT LOG
// =====================================================

async function createAuditLog(
    action,
    description
) {

    try {

        await dreypellaDB

            .collection(
                "auditLogs"
            )

            .add({

                action:
                    action,

                description:
                    description,

                adminId:
                    currentAdmin.uid,

                adminName:
                    currentAdmin.fullName || "",

                createdAt:
                    firebase.firestore
                        .FieldValue
                        .serverTimestamp()

            });

    } catch (error) {

        console.error(
            "Audit log error:",
            error
        );

    }

}


// =====================================================
// HELPERS
// =====================================================

function getValue(id) {

    const element =
        document.getElementById(id);

    return element
        ? element.value.trim()
        : "";

}


function numberInput(id) {

    const value =
        getValue(id);

    return Number(value || 0);

}


function setInput(
    id,
    value
) {

    const element =
        document.getElementById(id);

    if (
        element &&
        value !== undefined
    ) {

        element.value =
            value;

    }

}


function setText(
    id,
    value
) {

    const element =
        document.getElementById(id);

    if (element) {

        element.textContent =
            value;

    }

}


function formatMoney(
    amount
) {

    return Number(
        amount || 0
    ).toLocaleString(
        "en-NG"
    );

}


function escapeHTML(
    value
) {

    return String(
        value ?? ""
    )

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
