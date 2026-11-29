/*
    DREYPELLA RIDE
    PARTNER DELIVERY DASHBOARD
*/


let currentUser = null;

let currentPartner = null;

let selectedDeliveryId = null;
let availableDeliveries = [];

let activeDeliveryId = null;

let unsubscribeAssigned = null;
let unsubscribeMarketplaceJobs = null;

let unsubscribeActive = null;

let gpsWatchId = null;

let gpsActive = false;


/*
    PAGE ELEMENTS
*/

const updatePartnerLocation =
    firebase.functions().httpsCallable(
        "updatePartnerLocation"
    );

const getAvailableDeliveries =
    firebase.functions().httpsCallable(
        "getAvailableDeliveries"
    );

const acceptDelivery =
    firebase.functions().httpsCallable(
        "acceptDelivery"
    );

const completeDeliveryFunction =
    firebase.functions().httpsCallable(
        "completeDelivery"
    );

const marketplaceJobList = document.getElementById("marketplaceJobList");

const availableDeliveryList =
    document.getElementById(
        "availableDeliveryList"
    );

const deliveryList =
    document.getElementById(
        "deliveryList"
    );

const message =
    document.getElementById(
        "message"
    );

const availabilityStatus =
    document.getElementById(
        "availabilityStatus"
    );

const availabilityMessage =
    document.getElementById(
        "availabilityMessage"
    );

const availabilityButton =
    document.getElementById(
        "availabilityButton"
    );

const activeSection =
    document.getElementById(
        "activeDeliverySection"
    );

const activeDelivery =
    document.getElementById(
        "activeDelivery"
    );

const partnerName =
    document.getElementById(
        "partnerName"
    );

const partnerRole =
    document.getElementById(
        "partnerRole"
    );

const gpsStatus =
    document.getElementById(
        "gpsStatus"
    );

const gpsButton =
    document.getElementById(
        "gpsButton"
    );

const latitude =
    document.getElementById(
        "latitude"
    );

const longitude =
    document.getElementById(
        "longitude"
    );

const accuracy =
    document.getElementById(
        "accuracy"
    );

const pickupActions =
    document.getElementById(
        "pickupActions"
    );

const deliveryActions =
    document.getElementById(
        "deliveryActions"
    );


/*
    START
*/

firebase.auth()
    .onAuthStateChanged(
        async function(user) {

            if (!user) {

                window.location.href =
                    "login.html";

                return;

            }


            currentUser =
                user;


            await loadPartnerProfile();

        }
    );


/*
    LOAD PARTNER PROFILE
*/

async function loadPartnerProfile() {

    try {

        const document =
            await db
                .collection(
                    "users"
                )
                .doc(
                    currentUser.uid
                )
                .get();


        if (
            !document.exists
        ) {

            showMessage(
                "Your user profile could not be found."
            );

            return;

        }


        currentPartner =
            document.data();


        const allowedRoles = [

            "WALKER",
            "RIDER",
            "DRIVER"

        ];


        if (
            !allowedRoles.includes(
                currentPartner.role
            )
        ) {

            showMessage(
                "This page is only available to delivery partners."
            );

            return;

        }


        partnerName.textContent =
            currentPartner.fullName ||
            currentPartner.name ||
            "Partner";


        partnerRole.textContent =
            formatRole(
                currentPartner.role
            );


        loadDeliveries();


    } catch (error) {

        console.error(
            error
        );

        showMessage(
            "Unable to load your partner profile."
        );

    }

}


/*
    LOAD ASSIGNED DELIVERIES
*/

function loadDeliveries() {
    if (
        !currentUser ||
        !currentPartner
    ) {
        return;
    }

    if (unsubscribeAssigned) {
        unsubscribeAssigned();
    }

    availableDeliveryList.innerHTML =
        `<div class="loading">
            Loading available deliveries...
        </div>`;

    deliveryList.innerHTML =
        `<div class="loading">
            Loading assigned deliveries...
        </div>`;

    refreshAvailableDeliveries();

    unsubscribeAssigned =
        db
            .collection("deliveries")
            .where(
                "partnerId",
                "==",
                currentUser.uid
            )
            .onSnapshot(
                function(snapshot) {
                    renderDeliveries(
                        snapshot
                    );
                },
                function(error) {
                    console.error(error);
                    showMessage("Unable to load assigned deliveries.");
                }
            );

    if (unsubscribeMarketplaceJobs) {
        unsubscribeMarketplaceJobs();
    }
    unsubscribeMarketplaceJobs = db.collection("marketplaceDeliveryJobs")
        .where("assignedPartnerId", "==", currentUser.uid)
        .onSnapshot(snapshot => renderMarketplaceJobs(snapshot), error => {
            console.error("Marketplace jobs listener failed:", error);
            marketplaceJobList.innerHTML = `<div class="loading">Unable to load assigned Marketplace jobs.</div>`;
        });
}

async function refreshAvailableDeliveries() {
    try {
        const result =
            await getAvailableDeliveries({});

        availableDeliveries =
            Array.isArray(result.data?.deliveries)
                ? result.data.deliveries
                : [];

        renderAvailableDeliveries();

    } catch (error) {
        console.error(
            "Unable to load available deliveries:",
            error
        );

        availableDeliveries = [];

        availableDeliveryList.innerHTML =
            `<div class="loading">
                ${escapeHtml(
                    error.message ||
                    "Unable to load available deliveries."
                )}
            </div>`;
    }
}

function renderAvailableDeliveries() {
    availableDeliveryList.innerHTML = "";

    if (
        availableDeliveries.length === 0
    ) {
        availableDeliveryList.innerHTML =
            `<div class="loading">
                No available deliveries nearby.
            </div>`;

        return;
    }

    const availableCards =
        availableDeliveries.map(
            function(delivery) {
                return createDeliveryCard(
                    delivery.deliveryId,
                    delivery,
                    true
                );
            }
        );

    availableCards.forEach(
        function(card) {
            availableDeliveryList.appendChild(
                card
            );
        }
    );
}

function renderDeliveries(
    snapshot
) {

    deliveryList.innerHTML = "";


    if (
        snapshot.empty
    ) {

        deliveryList.innerHTML =

            `<div class="loading">
                No assigned deliveries yet.
            </div>`;

        return;

    }


    let foundActive =
        false;


    snapshot.forEach(
        function(doc) {

            const delivery =
                doc.data();


            const card =
                createDeliveryCard(
                    doc.id,
                    delivery,
                    false
                );


            deliveryList.appendChild(
                card
            );


            if (
                [
                    "PARTNER_ASSIGNED",
                    "PICKED_UP",
                    "IN_TRANSIT"
                ].includes(
                    delivery.status
                )
            ) {

                foundActive =
                    true;


                activateDelivery(
                    doc.id,
                    delivery
                );

            }

        }
    );


    if (!foundActive) {

        activeSection.style.display =
            "none";

    }

}


async function markMarketplacePickupsCollected(jobId, button) {
    if (!window.confirm("Confirm that you have collected all vendor parcels for this order?")) return;
    button.disabled = true;
    button.textContent = "UPDATING...";
    try {
        const markInTransit = firebase.functions().httpsCallable("markMarketplaceDeliveryInTransit");
        await markInTransit({ jobId });
        showMessage("All pickups confirmed. The order is now marked in transit.", true);
    } catch (error) {
        console.error("Marketplace pickup confirmation failed:", error);
        showMessage(error.message || "Unable to confirm pickups.");
        button.disabled = false;
        button.textContent = "CONFIRM ALL PICKUPS COLLECTED";
    }
}

async function completeMarketplaceJob(jobId, card, button) {
    const otpInput = card.querySelector(".marketplace-delivery-otp");
    const deliveryOtp = String(otpInput?.value || "").trim();
    if (!/^\d{6}$/.test(deliveryOtp)) {
        showMessage("Enter the six-digit code provided by the customer.");
        return;
    }
    button.disabled = true;
    button.textContent = "VERIFYING...";
    try {
        const completeJob = firebase.functions().httpsCallable("completeMarketplaceDeliveryJob");
        await completeJob({ jobId, deliveryOtp });
        showMessage("Marketplace delivery completed successfully.", true);
    } catch (error) {
        console.error("Marketplace job completion failed:", error);
        showMessage(error.message || "Unable to complete this Marketplace delivery.");
        button.disabled = false;
        button.textContent = "CONFIRM DELIVERY";
    }
}

function renderMarketplaceJobs(snapshot) {
    marketplaceJobList.innerHTML = "";
    if (snapshot.empty) {
        marketplaceJobList.innerHTML = `<div class="loading">No assigned Marketplace orders.</div>`;
        return;
    }

    snapshot.forEach(doc => {
        const job = doc.data() || {};
        const card = document.createElement("article");
        card.className = "delivery-card marketplace-job-card";
        const pickups = Array.isArray(job.pickups) ? job.pickups : [];
        const pickupMarkup = pickups.map((pickup, index) => {
            const address = [pickup.addressLine, pickup.landmark, pickup.city, pickup.state, pickup.country].filter(Boolean).join(", ");
            const contact = [pickup.contactName, pickup.contactPhone].filter(Boolean).join(" · ");
            return `<div class="marketplace-pickup"><strong>${index + 1}. ${escapeHtml(pickup.vendorName || "Vendor pickup")}</strong><span>${escapeHtml(address)}</span><small>${escapeHtml(contact)}</small>${pickup.instructions ? `<small>${escapeHtml(pickup.instructions)}</small>` : ""}</div>`;
        }).join("");
        const destination = job.destination || {};
        const destinationText = [destination.address, destination.city, destination.state, destination.country].filter(Boolean).join(", ");
        card.innerHTML = `
            <div class="delivery-card-top">
                <div><h3>${escapeHtml(job.orderReference || job.orderId || doc.id)}</h3><p>Multi-vendor Marketplace order · ${Number(job.vendorCount || pickups.length)} pickup(s)</p></div>
                <span class="status-badge">${escapeHtml(String(job.status || "ASSIGNED").replace(/_/g, " "))}</span>
            </div>
            <div class="marketplace-pickups">${pickupMarkup || `<span>Pickup details are not available. Contact Dreypella.</span>`}</div>
            <div class="marketplace-destination"><strong>Customer destination</strong><span>${escapeHtml(destinationText || "Destination details unavailable")}</span></div>
            <div class="marketplace-destination"><strong>Customer contact</strong><span>${escapeHtml(job.customerName || "Customer")} · ${escapeHtml(job.customerPhone || "Phone unavailable")}</span></div>
            ${job.deliveryNotes ? `<div class="marketplace-destination"><strong>Dispatch instructions</strong><span>${escapeHtml(job.deliveryNotes)}</span></div>` : ""}
            <p class="marketplace-job-help">${job.routePlanStatus === "OPTIMIZED" && job.routePlan ? "Optimized direct route: " + Number(job.routePlan.distanceKm || 0).toFixed(2) + " km, about " + Math.round(Number(job.routePlan.durationMinutes || 0)) + " minutes. " : "Follow the confirmed pickup sequence and dispatcher instructions. "}${String(job.fulfilmentMethod || "").toUpperCase() === "HUB" ? "Collect the consolidated parcels from the approved hub listed below." : "Visit every listed vendor pickup before travelling to the customer destination."} Ask the customer for the six-digit delivery code only after arrival.</p>
            ${String(job.status || "").toUpperCase() === "PARTNER_ASSIGNED" ? `
                <button class="primary-btn marketplace-pickups-collected" type="button">CONFIRM ALL PICKUPS COLLECTED</button>
            ` : ""}
            ${String(job.status || "").toUpperCase() === "IN_TRANSIT" ? `
                <div class="marketplace-completion">
                    <input class="marketplace-delivery-otp" type="text" inputmode="numeric" maxlength="6" placeholder="Customer delivery code" aria-label="Customer delivery code">
                    <button class="primary-btn marketplace-complete-button" type="button">CONFIRM DELIVERY</button>
                </div>
            ` : ""}
            ${String(job.status || "").toUpperCase() === "DELIVERED" ? `<p class="marketplace-job-help">Delivery completed.</p>` : ""}
        `;
        const pickupsButton = card.querySelector(".marketplace-pickups-collected");
        if (pickupsButton) {
            pickupsButton.addEventListener("click", function() {
                markMarketplacePickupsCollected(doc.id, pickupsButton);
            });
        }
        const completeButton = card.querySelector(".marketplace-complete-button");
        if (completeButton) {
            completeButton.addEventListener("click", function() {
                completeMarketplaceJob(doc.id, card, completeButton);
            });
        }
        marketplaceJobList.appendChild(card);
    });
}

/*
    CREATE DELIVERY CARD
*/

function createDeliveryCard(
    id,
    delivery,
    isAvailable = false
) {

    const card =
        document.createElement(
            "div"
        );


    card.className =
        "delivery-card";


    const pickup =
        delivery.pickup?.address ||
        delivery.pickup?.name ||
        "Pickup";


    const destinations =
        getDeliveryDestinations(delivery);


    const status =
        formatStatus(
            delivery.status
        );


    const canAccept =
        isAvailable &&
        !delivery.partnerId;


    card.innerHTML = `

        <div class="delivery-card-top">

            <div>

                <h3>
                    ${escapeHtml(
                        delivery.bookingReference ||
                        "Delivery"
                    )}
                </h3>

                <p>
                    ${escapeHtml(
                        formatMethod(
                            delivery.method
                        )
                    )}
                </p>

            </div>

            <span class="status-badge">
                ${escapeHtml(status)}
            </span>

        </div>


        <div class="card-route">

            <div class="card-location">

                <div class="location-dot"></div>

                <div>

                    <strong>
                        Pickup
                    </strong>

                    <span>
                        ${escapeHtml(
                            pickup
                        )}
                    </span>

                </div>

            </div>


            <div class="card-location">

                <div class="location-dot"></div>

                <div>

                    <strong>
                        ${
                            destinations.length > 1
                                ? `Destinations (${destinations.length})`
                                : "Destination"
                        }
                    </strong>

                    <span>
                        ${
                            destinations.map(
                                function(item) {
                                    return `${item.number}. ${escapeHtml(item.text)}`;
                                }
                            ).join("<br>")
                        }
                    </span>

                </div>

            </div>

        </div>


        <div class="card-bottom">

            <span class="price">
                ₦${formatMoney(
                    delivery.customerPrice
                )}
            </span>

            ${
                canAccept

                    ? `<button
                        class="primary-btn"
                        onclick="openAcceptModal('${id}')"
                    >
                        ACCEPT DELIVERY
                    </button>`

                    : `<span>
                        ${escapeHtml(
                            status
                        )}
                    </span>`
            }

        </div>

    `;


    return card;

}


/*
    OPEN ACCEPT MODAL
*/

async function openAcceptModal(
    deliveryId
) {

    selectedDeliveryId =
        deliveryId;


    try {

        const document =
            await db
                .collection(
                    "deliveries"
                )
                .doc(
                    deliveryId
                )
                .get();


        if (
            !document.exists
        ) {

            showMessage(
                "Delivery no longer exists."
            );

            return;

        }


        const delivery =
            document.data();


        const pickup =
            delivery.pickup?.address ||
            delivery.pickup?.name ||
            "Pickup";


        const destinations =
            getDeliveryDestinations(delivery);


        document.getElementById(
            "acceptDetails"
        ).innerHTML = `

            <div class="detail-row">

                <span>
                    Booking
                </span>

                <strong>
                    ${escapeHtml(
                        delivery.bookingReference
                    )}
                </strong>

            </div>


            <div class="detail-row">

                <span>
                    Pickup
                </span>

                <strong>
                    ${escapeHtml(
                        pickup
                    )}
                </strong>

            </div>


            <div class="detail-row">

                <span>
                    ${
                        destinations.length > 1
                            ? `Destinations (${destinations.length})`
                            : "Destination"
                    }
                </span>

                <strong>
                    ${
                        destinations.map(
                            function(item) {
                                return `${item.number}. ${escapeHtml(item.text)}`;
                            }
                        ).join("<br>")
                    }
                </strong>

            </div>


            <div class="detail-row">

                <span>
                    Package
                </span>

                <strong>
                    ${escapeHtml(
                        delivery.packageCategory ||
                        "Package"
                    )}
                </strong>

            </div>


            <div class="detail-row">

                <span>
                    Distance
                </span>

                <strong>
                    ${
                        delivery.distanceKm
                            ? Number(
                                delivery.distanceKm
                            ).toFixed(1) +
                              " km"
                            : "—"
                    }
                </strong>

            </div>

        `;


        document.getElementById(
            "acceptModal"
        ).style.display =
            "flex";


    } catch (error) {

        console.error(
            error
        );

        showMessage(
            "Unable to open delivery."
        );

    }

}


/*
    CLOSE MODAL
*/

function closeAcceptModal() {

    document.getElementById(
        "acceptModal"
    ).style.display =
        "none";

}


/*
    ACCEPT DELIVERY
*/

async function acceptSelectedDelivery() {

    if (
        !selectedDeliveryId
    ) {

        return;
    }


    try {

        const result =
            await acceptDelivery({
                deliveryId:
                    selectedDeliveryId
            });


        closeAcceptModal();


        showMessage(
            "Delivery accepted successfully.",
            true
        );


        activeDeliveryId =
            selectedDeliveryId;

        updateAvailabilityUI();

        console.log(
            "Delivery accepted:",
            result
        );

    } catch (error) {

        console.error(
            "Delivery acceptance failed:",
            error
        );

        showMessage(
            error.message ||
            "Unable to accept delivery."
        );
    }

}
/*
    ACTIVATE DELIVERY
*/

function activateDelivery(
    id,
    delivery
) {

    activeDeliveryId =
        id;


    activeSection.style.display =
        "block";


    renderActiveDelivery(
        delivery
    );


    if (
        unsubscribeActive
    ) {

        unsubscribeActive();

    }


    unsubscribeActive =
        db
            .collection(
                "deliveries"
            )
            .doc(
                id
            )

            .onSnapshot(

                function(doc) {

                    if (
                        !doc.exists
                    ) {

                        return;

                    }


                    renderActiveDelivery(
                        doc.data()
                    );

                }

            );

}


/*
    RENDER ACTIVE DELIVERY
*/

function renderActiveDelivery(
    delivery
) {

    const pickup =
        delivery.pickup?.address ||
        delivery.pickup?.name ||
        "Pickup";


    const destinations =
        getDeliveryDestinations(delivery);


    activeDelivery.innerHTML = `

        <div class="route">

            <div class="route-box">

                <small>
                    PICKUP
                </small>

                <strong>
                    ${escapeHtml(
                        pickup
                    )}
                </strong>

            </div>


            <div class="route-arrow">
                →
            </div>


            <div class="route-box">

                <small>
                    ${
                        destinations.length > 1
                            ? `DESTINATIONS (${destinations.length})`
                            : "DESTINATION"
                    }
                </small>

                <strong>
                    ${
                        destinations.map(
                            function(item) {
                                return `${item.number}. ${escapeHtml(item.text)}`;
                            }
                        ).join("<br>")
                    }
                </strong>

            </div>

        </div>


        <div class="delivery-meta">

            <div class="meta-item">

                <span>
                    Booking
                </span>

                <strong>
                    ${escapeHtml(
                        delivery.bookingReference
                    )}
                </strong>

            </div>


            <div class="meta-item">

                <span>
                    Method
                </span>

                <strong>
                    ${escapeHtml(
                        formatMethod(
                            delivery.method
                        )
                    )}
                </strong>

            </div>


            <div class="meta-item">

                <span>
                    Distance
                </span>

                <strong>
                    ${
                        delivery.distanceKm
                            ? Number(
                                delivery.distanceKm
                            ).toFixed(1) +
                              " km"
                            : "—"
                    }
                </strong>

            </div>

        </div>

    `;


    document.getElementById(
        "activeStatus"
    ).textContent =
        formatStatus(
            delivery.status
        );


    /*
        Show correct action.
    */

    if (
        delivery.status ===
        "PICKED_UP" ||
        delivery.status ===
        "IN_TRANSIT"
    ) {

        pickupActions.style.display =
            "none";


        deliveryActions.style.display =
            "block";

    } else {

        pickupActions.style.display =
            "block";


        deliveryActions.style.display =
            "none";

    }

}


/*
    VERIFY PICKUP OTP
*/

async function verifyPickup() {

    if (!activeDeliveryId) {

        showMessage(
            "There is no active delivery."
        );

        return;

    }


    const input =
        document.getElementById(
            "pickupOtp"
        );


    const otp =
        input.value.trim();


    if (
        otp.length !== 6
    ) {

        showMessage(
            "Enter the 6-digit pickup OTP."
        );

        return;

    }


    try {

        const ref =
            db
                .collection(
                    "deliveries"
                )
                .doc(
                    activeDeliveryId
                );


        const document =
            await ref.get();


        if (
            !document.exists
        ) {

            throw new Error(
                "Delivery not found."
            );

        }


        const delivery =
            document.data();


        /*
            In production the OTP should be
            verified server-side.

            This frontend check is only for
            the current development stage.
        */

        if (
            delivery.pickupOtp &&
            delivery.pickupOtp !== otp
        ) {

            throw new Error(
                "Incorrect pickup OTP."
            );

        }


        await ref.update({

            status:
                "PICKED_UP",

            pickupVerified:
                true,

            pickupVerifiedAt:
                firebase.firestore
                    .FieldValue
                    .serverTimestamp(),

            updatedAt:
                firebase.firestore
                    .FieldValue
                    .serverTimestamp()

        });


        input.value = "";


        showMessage(
            "Pickup verified. Package is now in transit.",
            true
        );


        startGPS();


    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message
        );

    }

}


/*
    VERIFY DELIVERY OTP
*/

async function verifyDelivery() {
    if (!activeDeliveryId) {
        return;
    }

    const input =
        document.getElementById(
            "deliveryOtp"
        );

    const otp = input.value.trim();

    if (!/^\d{6}$/.test(otp)) {
        showMessage(
            "Enter the 6-digit delivery OTP."
        );
        return;
    }

    try {

        const ref =
            db
                .collection(
                    "deliveries"
                )
                .doc(
                    activeDeliveryId
                );

        const document =
            await ref.get();

        if (
            !document.exists
        ) {
            throw new Error(
                "Delivery not found."
            );
        }

        const delivery =
            document.data();

        if (
            delivery.deliveryOtp &&
            delivery.deliveryOtp !== otp
        ) {
            throw new Error(
                "Incorrect delivery OTP."
            );
        }

        showMessage(
            "Delivery OTP verified. You can now complete the delivery.",
            true
        );

    } catch (error) {

        console.error(
            error
        );

        showMessage(
            error.message
        );
    }
}

/*
    COMPLETE DELIVERY
*/

async function completeDelivery() {
    if (!activeDeliveryId) {
        return;
    }

    const input =
        document.getElementById(
            "deliveryOtp"
        );

    const otp =
        input
            ? input.value.trim()
            : "";

    if (!/^\d{6}$/.test(otp)) {
        showMessage(
            "Enter the 6-digit delivery OTP."
        );
        return;
    }

    try {

        const result =
            await completeDeliveryFunction({
                deliveryId:
                    activeDeliveryId,
                deliveryOtp:
                    otp
            });

        const data =
            result.data || {};

        /*
            Stop GPS only after the
            server confirms completion.
        */
        stopGPS();

        showMessage(
            "Delivery completed successfully.",
            true
        );

        activeSection.style.display =
            "none";

        activeDeliveryId =
            null;

        updateAvailabilityUI();
        loadDeliveries();

        console.log(
            "Delivery completion result:",
            data
        );

    } catch (error) {

        console.error(
            "Delivery completion error:",
            error
        );

        showMessage(
            error.message ||
            "Unable to complete delivery."
        );
    }
}

/*
    PARTNER AVAILABILITY
*/

function updateAvailabilityUI() {

    if (gpsActive) {

        availabilityStatus.textContent =
            activeDeliveryId
                ? "BUSY"
                : "ONLINE";

        availabilityMessage.textContent =
            activeDeliveryId
                ? "You are online but currently handling a delivery."
                : "You are online and available for nearby deliveries.";

        availabilityButton.textContent =
            "GO OFFLINE";

    } else {

        availabilityStatus.textContent =
            "OFFLINE";

        availabilityMessage.textContent =
            "Go online and make yourself available to receive nearby delivery requests.";

        availabilityButton.textContent =
            "GO ONLINE";
    }
}


function toggleAvailability() {

    if (gpsActive) {

        stopGPS();

    } else {

        startGPS();

    }

    updateAvailabilityUI();
}


/*
    GPS
*/

function toggleGPS() {

    if (gpsActive) {

        stopGPS();

    } else {

        startGPS();

    }

}


function startGPS() {

    if (
        !navigator.geolocation
    ) {

        showMessage(
            "GPS is not supported on this device."
        );

        return;

    }


    gpsActive =
        true;


    gpsButton.textContent =
        "STOP GPS";


    gpsStatus.textContent =
        "GPS is active";


    gpsWatchId =
        navigator.geolocation.watchPosition(

            function(position) {

                updateGPS(
                    position
                );

            },

            function(error) {

                console.error(
                    error
                );


                gpsStatus.textContent =
                    "Unable to access GPS";

                gpsActive = false;

                if (
                    gpsWatchId !== null
                ) {
                    navigator.geolocation.clearWatch(
                        gpsWatchId
                    );
                    gpsWatchId = null;
                }

                updateAvailabilityUI();

                showMessage(
                    "Please allow location access."
                );

            },

            {

                enableHighAccuracy:
                    true,

                maximumAge:
                    5000,

                timeout:
                    15000

            }

        );

}


async function stopGPS() {

    if (
        gpsWatchId !== null
    ) {

        navigator.geolocation
            .clearWatch(
                gpsWatchId
            );

    }


    gpsWatchId =
        null;


    gpsActive =
        false;


    gpsButton.textContent =
        "START GPS";


    gpsStatus.textContent =
        "GPS not started";


    try {

        await updatePartnerLocation({

            online:
                false,

            available:
                false

        });

    } catch (error) {

        console.error(
            "Failed to stop partner location sharing:",
            error
        );

    }


    if (
        activeDeliveryId
    ) {

        db
            .collection(
                "deliveries"
            )
            .doc(
                activeDeliveryId
            )
            .update({

                "tracking.active":
                    false,

                updatedAt:
                    firebase.firestore
                        .FieldValue
                        .serverTimestamp()

            })
            .catch(
                console.error
            );

    }

}


/*
    SEND GPS TO FIRESTORE
*/

async function updateGPS(
    position
) {

    const coords =
        position.coords;


    latitude.textContent =
        coords.latitude.toFixed(6);


    longitude.textContent =
        coords.longitude.toFixed(6);


    accuracy.textContent =
        Math.round(
            coords.accuracy
        ) +
        " m";


    gpsStatus.textContent =
        "Location sharing active";


    try {

        await updatePartnerLocation({

            online:
                true,

            available:
                !activeDeliveryId,

            latitude:
                coords.latitude,

            longitude:
                coords.longitude,

            accuracy:
                coords.accuracy

        });


        if (
            activeDeliveryId
        ) {

            await db
                .collection(
                    "deliveries"
                )
                .doc(
                    activeDeliveryId
                )
                .update({

                    "tracking.active":
                        true,

                    "tracking.latitude":
                        coords.latitude,

                    "tracking.longitude":
                        coords.longitude,

                    "tracking.accuracy":
                        coords.accuracy,

                    "tracking.heading":
                        coords.heading,

                    "tracking.speed":
                        coords.speed,

                    "tracking.lastUpdated":
                        firebase.firestore
                            .FieldValue
                            .serverTimestamp(),

                    updatedAt:
                        firebase.firestore
                            .FieldValue
                            .serverTimestamp()

                });

        }

    } catch (error) {

        console.error(
            "GPS update failed:",
            error
        );

    }

}


/*
    FORMAT ROLE
*/

function formatRole(
    role
) {

    const roles = {

        WALKER:
            "Walker",

        RIDER:
            "Rider",

        DRIVER:
            "Vehicle Driver"

    };


    return (
        roles[role] ||
        "Delivery Partner"
    );

}


/*
    FORMAT METHOD
*/

function formatMethod(
    method
) {

    const methods = {

        WALKER:
            "Walker",

        RIDER:
            "Rider",

        VEHICLE:
            "Vehicle Driver",

        DRIVER:
            "Vehicle Driver"

    };


    return (
        methods[method] ||
        "Delivery Partner"
    );

}


/*
    FORMAT STATUS
*/

function formatStatus(
    status
) {

    const statuses = {

        PAYMENT_PENDING:
            "Payment Pending",

        PAYMENT_CONFIRMED:
            "Payment Confirmed",

        PARTNER_ASSIGNED:
            "Assigned",

        PICKED_UP:
            "Picked Up",

        IN_TRANSIT:
            "In Transit",

        DELIVERED:
            "Delivered",

        CANCELLED:
            "Cancelled"

    };


    return (
        statuses[status] ||
        "Processing"
    );

}


/*
    FORMAT MONEY
*/

function formatMoney(
    amount
) {

    return Number(
        amount || 0
    ).toLocaleString(
        "en-NG"
    );

}


/*
    MESSAGE
*/

function showMessage(
    text,
    success = false
) {

    message.textContent =
        text;


    message.style.display =
        "block";


    if (success) {

        message.style.background =
            "#E8F7EE";

        message.style.color =
            "#16803C";

    } else {

        message.style.background =
            "#FFF3F3";

        message.style.color =
            "#E31B23";

    }


    setTimeout(
        function() {

            message.style.display =
                "none";

        },
        5000
    );

}


/*
    BASIC HTML ESCAPING
*/

function getDeliveryDestinations(delivery) {
    if (Array.isArray(delivery?.destinations) &&
        delivery.destinations.length) {
        return delivery.destinations.map((item, index) => {
            const destination =
                item?.destination || item || {};

            return {
                number: index + 1,
                text:
                    destination.address ||
                    destination.name ||
                    "Destination"
            };
        });
    }

    return [{
        number: 1,
        text:
            delivery?.destination?.address ||
            delivery?.destination?.name ||
            "Destination"
    }];
}


function escapeHtml(
    value
) {

    return String(
        value || ""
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


/*
    CLEANUP
*/

window.addEventListener(
    "beforeunload",
    function() {

        if (
            unsubscribeAssigned
        ) {

            unsubscribeAssigned();

        }


        if (
            unsubscribeActive
        ) {

            unsubscribeActive();

        }


        stopGPS();

    }
);
