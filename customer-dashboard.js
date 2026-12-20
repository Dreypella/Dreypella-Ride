/* =========================================
   DREYPELLA RIDE
   CUSTOMER DASHBOARD
========================================= */

document.addEventListener("DOMContentLoaded", function () {

    /* =========================================
       FIREBASE CHECK
    ========================================= */

    if (typeof firebase === "undefined") {
        console.error("Firebase has not loaded.");
        return;
    }

    const auth = firebase.auth();
    const db = firebase.firestore();


    /* =========================================
       ELEMENTS
    ========================================= */

    const sidebar = document.getElementById("sidebar");
    const menuButton = document.getElementById("menuButton");
    const logoutButton = document.getElementById("logoutButton");

    const profileName = document.getElementById("profileName");
    const profileAvatar = document.getElementById("profileAvatar");

    const walletBalance = document.getElementById("walletBalance");
    const activeOrders = document.getElementById("activeOrders");
    const completedTrips = document.getElementById("completedTrips");

    const notificationCount =
        document.getElementById("notificationCount");

    const activeTripSection =
        document.getElementById("activeTripSection");

    const activeTripStatus =
        document.getElementById("activeTripStatus");

    const activePickup =
        document.getElementById("activePickup");

    const activeDestination =
        document.getElementById("activeDestination");

    const activityList =
        document.getElementById("activityList");


    /* =========================================
       MOBILE MENU
    ========================================= */

    if (menuButton) {

        menuButton.addEventListener("click", function () {

            sidebar.classList.toggle("open");

        });

    }


    /* =========================================
       CLOSE MOBILE MENU WHEN LINK IS CLICKED
    ========================================= */

    document.querySelectorAll(".nav-link").forEach(function (link) {

        link.addEventListener("click", function () {

            if (window.innerWidth <= 700) {
                sidebar.classList.remove("open");
            }

        });

    });


    /* =========================================
       AUTHENTICATION
    ========================================= */

    auth.onAuthStateChanged(async function (user) {

        if (!user) {

            window.location.href = "login.html";

            return;
        }


        console.log("Customer logged in:", user.uid);


        await loadUserProfile(user);

        await loadReferralCode(user);

        await loadWallet(user);

        await loadNotifications(user);

        await loadOrders(user);

        await loadCompletedTrips(user);

        await loadRecentActivity(user);

        await loadActiveTrip(user);
        await loadConsolidationProposals(user);

    });


    /* =========================================
       USER PROFILE
    ========================================= */

    async function loadUserProfile(user) {

        try {

            const userDoc = await db
                .collection("users")
                .doc(user.uid)
                .get();


            let name = "Customer";


            if (userDoc.exists) {

                const data = userDoc.data();

                name =
                    data.fullName ||
                    data.name ||
                    user.displayName ||
                    "Customer";

            } else {

                name =
                    user.displayName ||
                    "Customer";

            }


            profileName.textContent = name;


            const firstLetter =
                name.charAt(0).toUpperCase();


            profileAvatar.textContent = firstLetter;


        } catch (error) {

            console.error(
                "Could not load user profile:",
                error
            );

        }

    }


    /* =========================================
       WALLET
    ========================================= */

    async function loadWallet(user) {

        try {

            const walletDoc = await db
                .collection("wallets")
                .doc(user.uid)
                .get();


            if (!walletDoc.exists) {

                walletBalance.textContent = "₦0.00";

                return;
            }


            const data = walletDoc.data();


            const balance =
                Number(data.availableBalance || 0);


            walletBalance.textContent =
                formatNaira(balance);


        } catch (error) {

            console.error(
                "Wallet loading error:",
                error
            );

            walletBalance.textContent = "₦0.00";

        }

    }


    /* =========================================
       NOTIFICATIONS
    ========================================= */

    async function loadNotifications(user) {

        try {

            const snapshot = await db
                .collection("notifications")
                .where("userId", "==", user.uid)
                .where("read", "==", false)
                .limit(20)
                .get();


            notificationCount.textContent =
                snapshot.size;


        } catch (error) {

            console.error(
                "Notification error:",
                error
            );

            notificationCount.textContent = "0";

        }

    }


    /* =========================================
       ACTIVE ORDERS
    ========================================= */

    async function loadOrders(user) {

        try {

            const snapshot = await db
                .collection("marketplaceOrders")
                .where("customerId", "==", user.uid)
                .where("status", "in", [
                    "PENDING_PAYMENT",
                    "PENDING",
                    "ACCEPTED",
                    "PROCESSING",
                    "READY_FOR_PICKUP",
                    "OUT_FOR_DELIVERY"
                ])
                .get();


            activeOrders.textContent =
                snapshot.size;


        } catch (error) {

            console.error(
                "Orders error:",
                error
            );

            activeOrders.textContent = "0";

        }

    }


    /* =========================================
       COMPLETED TRIPS
    ========================================= */

    async function loadCompletedTrips(user) {

        try {

            const snapshot = await db
                .collection("rideBookings")
                .where("userId", "==", user.uid)
                .where("status", "==", "COMPLETED")
                .where("paymentStatus", "==", "PAID")
                .get();


            completedTrips.textContent =
                snapshot.size;


        } catch (error) {

            console.error(
                "Completed rides error:",
                error
            );

            completedTrips.textContent = "0";

        }

    }


    /* =========================================
       ACTIVE TRIP
    ========================================= */

    async function loadConsolidationProposals(user) {
        const container = document.getElementById("consolidationProposalList");
        if (!container) return;

        container.textContent = "Loading shared-ride offers...";

        try {
            // Customers may read only their own rideBookings. Filter by owner
            // first, then keep only requests with an active consolidation offer.
            const snapshot = await db
                .collection("rideBookings")
                .where("userId", "==", user.uid)
                .get();

            const proposals = snapshot.docs
                .map(function (doc) {
                    return { requestId: doc.id, ...doc.data() };
                })
                .filter(function (request) {
                    return (
                        request.requestType === "CUSTOM_REQUEST" &&
                        ["PROPOSED", "ACCEPTED"].includes(request.consolidationStatus)
                    );
                })
                .sort(function (a, b) {
                    const aTime = a.proposedAt && typeof a.proposedAt.toMillis === "function"
                        ? a.proposedAt.toMillis()
                        : 0;
                    const bTime = b.proposedAt && typeof b.proposedAt.toMillis === "function"
                        ? b.proposedAt.toMillis()
                        : 0;
                    return bTime - aTime;
                });

            container.replaceChildren();

            if (!proposals.length) {
                container.textContent = "No shared-ride offers at the moment.";
                return;
            }

            proposals.forEach(function (request) {
                const card = document.createElement("article");
                card.className = "active-trip-card";

                const heading = document.createElement("h3");
                heading.textContent =
                    (request.fromCity || request.from || "Pickup") +
                    " → " +
                    (request.toCity || request.to || "Destination");

                const date = document.createElement("p");
                date.textContent =
                    "Proposed travel date: " +
                    (request.proposedTripDate || request.travelDate || "Not specified");

                const details = document.createElement("p");
                details.textContent = request.proposedTripTime
                    ? "Proposed departure time: " + request.proposedTripTime
                    : "Departure time will be confirmed by Dreypella.";

                const status = document.createElement("p");
                status.textContent = request.consolidationStatus === "ACCEPTED"
                    ? "Status: Accepted — awaiting admin trip scheduling."
                    : "Status: Awaiting your response.";

                card.append(heading, date, details, status);

                if (request.consolidationStatus === "PROPOSED") {
                    const actions = document.createElement("div");
                    actions.className = "consolidation-response-actions";

                    const acceptButton = document.createElement("button");
                    acceptButton.type = "button";
                    acceptButton.className = "primary-button";
                    acceptButton.textContent = "ACCEPT OFFER";

                    const declineButton = document.createElement("button");
                    declineButton.type = "button";
                    declineButton.className = "primary-button";
                    declineButton.textContent = "DECLINE OFFER";

                    const buttons = [acceptButton, declineButton];

                    async function submitResponse(response) {
                        buttons.forEach(function (button) {
                            button.disabled = true;
                        });

                        try {
                            const respond = firebase.functions()
                                .httpsCallable("respondToRideConsolidation");

                            await respond({
                                requestId: request.requestId,
                                response: response
                            });

                            await loadConsolidationProposals(user);
                        } catch (error) {
                            console.error("Consolidation response error:", error);
                            buttons.forEach(function (button) {
                                button.disabled = false;
                            });
                            alert(
                                error.message ||
                                "Unable to submit your response. Please try again."
                            );
                        }
                    }

                    acceptButton.addEventListener("click", function () {
                        submitResponse("ACCEPTED");
                    });

                    declineButton.addEventListener("click", function () {
                        submitResponse("DECLINED");
                    });

                    actions.append(acceptButton, declineButton);
                    card.appendChild(actions);
                }

                container.appendChild(card);
            });
        } catch (error) {
            console.error("Consolidation proposals error:", error);
            container.textContent =
                "Shared-ride offers are temporarily unavailable. Please try again later.";
        }
    }

    async function loadReferralCode(user) {
        const codeElement = document.getElementById("myReferralCode");
        const copyButton = document.getElementById("copyReferralCode");
        const message = document.getElementById("referralMessage");
        if (!codeElement || !copyButton || !message) return;

        try {
            let snapshot = await db.collection("users").doc(user.uid).get();
            let code = snapshot.exists ? String(snapshot.data().referralCode || "") : "";
            if (!code) {
                const ensureReferralCode = firebase.functions().httpsCallable("ensureReferralCode");
                const result = await ensureReferralCode({});
                code = result.data && result.data.referralCode ? String(result.data.referralCode) : "";
                snapshot = await db.collection("users").doc(user.uid).get();
            }
            codeElement.textContent = code || "Code not available";
            copyButton.disabled = !code;
            const linkInput = document.getElementById("myReferralLink");
            const copyLinkButton = document.getElementById("copyReferralLink");
            const whatsappButton = document.getElementById("shareReferralWhatsApp");
            const referralRows = document.getElementById("customerReferralRows");
            const referralCount = document.getElementById("customerReferralCount");
            if (code && linkInput && copyLinkButton) {
                const referralUrl = new URL("register.html", window.location.href);
                referralUrl.searchParams.set("role", "CUSTOMER");
                referralUrl.searchParams.set("ref", code);
                linkInput.value = referralUrl.href;
                copyLinkButton.disabled = false;
                copyLinkButton.onclick = async function () {
                    try {
                        await navigator.clipboard.writeText(referralUrl.href);
                        message.textContent = "Referral link copied. Share it with friends.";
                    } catch (error) {
                        linkInput.focus();
                        linkInput.select();
                        message.textContent = "Select and copy your referral link.";
                    }
                };
                if (whatsappButton) {
                    whatsappButton.href = "https://wa.me/?text=" + encodeURIComponent("Join Dreypella Ride using my referral link: " + referralUrl.href);
                    whatsappButton.setAttribute("aria-disabled", "false");
                }
            }
            copyButton.onclick = async function () {
                try {
                    await navigator.clipboard.writeText(code);
                    message.textContent = "Referral code copied.";
                } catch (error) {
                    message.textContent = "Copy is unavailable on this browser. Select the code to copy it.";
                }
            };
            if (referralRows && referralCount) {
                try {
                    const referralSnapshot = await db.collection("referrals").where("referrerUserId", "==", user.uid).get();
                    const referrals = referralSnapshot.docs.map(function(doc) { return doc.data(); });
                    referrals.sort(function(a, b) {
                        const at = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
                        const bt = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
                        return bt - at;
                    });
                    referralCount.textContent = referrals.length + " referred sign-up" + (referrals.length === 1 ? "" : "s");
                    referralRows.innerHTML = referrals.length ? referrals.map(function(item) {
                        const date = item.createdAt && item.createdAt.toDate ? item.createdAt.toDate().toLocaleDateString("en-NG") : "Recently";
                        const role = String(item.referredRole || "CUSTOMER").replace(/_/g, " ");
                        const status = String(item.status || "PENDING").replace(/_/g, " ");
                        return "<div class='customer-referral-row'><span>" + escapeHTML(date) + "</span><span>" + escapeHTML(role) + "</span><strong>" + escapeHTML(status) + "</strong></div>";
                    }).join("") : "<p>No sign-ups yet. Share your referral link to invite friends.</p>";
                } catch (referralError) {
                    console.error("Customer referral history error:", referralError);
                    referralCount.textContent = "Referral history is temporarily unavailable.";
                }
            }
        } catch (error) {
            console.error("Referral code load error:", error);
            codeElement.textContent = "Unable to load code";
            copyButton.disabled = true;
        }
    }

    async function loadActiveTrip(user) {

        try {

            const snapshot = await db
                .collection("rideBookings")
                .where("userId", "==", user.uid)
                .limit(30)
                .get();

            const activeBookings = snapshot.docs
                .map(doc => ({ id: doc.id, ...doc.data() }))
                .filter(booking =>
                    (booking.status === "CONFIRMED" && booking.paymentStatus === "PAID") ||
                    (booking.status === "RESERVED" && booking.paymentStatus === "UNPAID")
                )
                .sort((a, b) => {
                    const aTime = a.createdAt && typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : 0;
                    const bTime = b.createdAt && typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : 0;
                    return bTime - aTime;
                });

            if (!activeBookings.length) {
                activeTripSection.style.display = "none";
                return;
            }

            const data = activeBookings[0];
            const isReserved = data.status === "RESERVED";
            activeTripSection.style.display = "block";

            activeTripStatus.textContent = isReserved
                ? "Reserved — payment due before boarding"
                : "Confirmed — payment received";

            activePickup.textContent =
                data.gatheringPoint || "Pickup location";

            activeDestination.textContent =
                data.finalDestination || data.toCity || "Destination";

            const trackingNote = document.getElementById("activeTripTrackingNote");
            if (trackingNote) {
                trackingNote.textContent = isReserved
                    ? "Your seat is reserved. Complete payment before boarding."
                    : data.driverId
                        ? "Your driver is assigned. Live location will appear after the driver starts sharing GPS."
                        : "Your ride is confirmed. Live tracking will appear here once a driver account is assigned.";
            }

            const paymentLink = document.getElementById("activeTripPaymentLink");
            if (paymentLink) {
                paymentLink.hidden = !isReserved;
                if (isReserved) {
                    paymentLink.href = "checkout.html?bookingId=" + encodeURIComponent(data.id);
                }
            }

            const trackingLink = document.getElementById("activeTripTrackingLink");
            if (trackingLink) {
                const canTrack = !isReserved && data.status === "CONFIRMED" &&
                    data.paymentStatus === "PAID";
                trackingLink.hidden = !canTrack;
                if (canTrack) {
                    trackingLink.href = "ride-tracking.html?bookingId=" + encodeURIComponent(data.id);
                }
            }


        } catch (error) {

            console.error(
                "Active trip error:",
                error
            );

            activeTripSection.style.display =
                "none";

        }

    }

    /* =========================================
       RECENT ACTIVITY
    ========================================= */

    async function loadRecentActivity(user) {

        try {

            const getCustomerTransactions =
                firebase.functions().httpsCallable("getCustomerTransactions");

            const result = await getCustomerTransactions({
                limit: 5
            });

            const transactions =
                result.data && Array.isArray(result.data.transactions)
                    ? result.data.transactions
                    : [];

            if (!transactions.length) {
                showEmptyActivity();
                return;
            }

            activityList.innerHTML = "";

            transactions.forEach(function (data) {

                const amount =
                    Number(data.amount || 0);


                const item =
                    document.createElement("div");


                item.className =
                    "activity-item";


                item.innerHTML = `

                    <div class="activity-icon">
                        ${getTransactionIcon(data.paymentType || data.type)}
                    </div>

                    <div class="activity-info">

                        <strong>
                            ${escapeHTML(
                                data.description ||
                                data.type ||
                                "Transaction"
                            )}
                        </strong>

                        <span>
                            ${formatDate(data.createdAt)}
                        </span>

                    </div>

                    <strong class="activity-amount">
                        ${formatNaira(amount)}
                    </strong>

                `;


                activityList.appendChild(item);

            });


        } catch (error) {

            console.error(
                "Activity error:",
                error
            );

            showEmptyActivity();

        }

    }


    /* =========================================
       EMPTY ACTIVITY
    ========================================= */

    function showEmptyActivity() {

        activityList.innerHTML = `

            <div class="empty-state">

                <div class="empty-icon">
                    🧾
                </div>

                <h3>No recent activity</h3>

                <p>
                    Your rides, deliveries and orders
                    will appear here.
                </p>

            </div>

        `;

    }


    /* =========================================
       LOGOUT
    ========================================= */

    if (logoutButton) {

        logoutButton.addEventListener(
            "click",
            async function () {

                try {

                    await auth.signOut();

                    window.location.href =
                        "index.html";

                } catch (error) {

                    console.error(
                        "Logout error:",
                        error
                    );

                    alert(
                        "Unable to logout. Please try again."
                    );

                }

            }
        );

    }


    /* =========================================
       FORMAT NAIRA
    ========================================= */

    function formatNaira(amount) {

        return "₦" +
            Number(amount || 0).toLocaleString(
                "en-NG",
                {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                }
            );

    }


    /* =========================================
       FORMAT STATUS
    ========================================= */

    function formatStatus(status) {

        if (!status) {
            return "Processing";
        }


        return status
            .replaceAll("_", " ")
            .toLowerCase()
            .replace(/\b\w/g, function (letter) {
                return letter.toUpperCase();
            });

    }


    /* =========================================
       TRANSACTION ICON
    ========================================= */

    function getTransactionIcon(type) {

        if (!type) {
            return "₦";
        }


        const value =
            type.toLowerCase();


        if (value.includes("ride")) {
            return "🚐";
        }

        if (value.includes("delivery")) {
            return "📦";
        }

        if (value.includes("order")) {
            return "🛍";
        }

        if (value.includes("withdraw")) {
            return "💸";
        }

        if (value.includes("referral")) {
            return "🎁";
        }

        return "₦";

    }


    /* =========================================
       DATE FORMAT
    ========================================= */

    function formatDate(timestamp) {

        if (!timestamp) {
            return "Recently";
        }


        try {

            let date;


            if (
                timestamp.toDate &&
                typeof timestamp.toDate === "function"
            ) {

                date = timestamp.toDate();

            } else {

                date = new Date(timestamp);

            }


            return date.toLocaleDateString(
                "en-NG",
                {
                    day: "numeric",
                    month: "short",
                    year: "numeric"
                }
            );

        } catch (error) {

            return "Recently";

        }

    }


    /* =========================================
       ESCAPE HTML
    ========================================= */

    function escapeHTML(value) {

        return String(value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

    }

});
