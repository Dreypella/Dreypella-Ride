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

let unsubscribeActive = null;
let unsubscribeMarketplaceJobs = null;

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

const availableDeliveryList =
    document.getElementById(
        "availableDeliveryList"
    );

const deliveryList =
    document.getElementById(
        "deliveryList"
    );

const marketplaceDeliveryList =
    document.getElementById("marketplaceDeliveryList");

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

    loadMarketplaceDeliveryJobs();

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

                    showMessage(
                        "Unable to load assigned deliveries."
                    );
                }
            );
}

function loadMarketplaceDeliveryJobs() {
    if (!currentUser || !marketplaceDeliveryList) return;
    if (unsubscribeMarketplaceJobs) unsubscribeMarketplaceJobs();

    marketplaceDeliveryList.innerHTML = '<div class="loading">Loading Marketplace dispatch jobs...</div>';
    unsubscribeMarketplaceJobs = db.collection("marketplaceDeliveryJobs")
        .where("assignedPartnerId", "==", currentUser.uid)
        .onSnapshot(snapshot => {
            renderMarketplaceDeliveryJobs(snapshot);
        }, error => {
            console.error("Marketplace dispatch listener error:", error);
            marketplaceDeliveryList.innerHTML = '<div class="loading">Unable to load Marketplace dispatch jobs.</div>';
        });
}

function renderMarketplaceDeliveryJobs(snapshot) {
    marketplaceDeliveryList.innerHTML = "";
    if (snapshot.empty) {
        marketplaceDeliveryList.innerHTML = '<div class="loading">No Marketplace deliveries are assigned to you.</div>';
        return;
    }

    snapshot.forEach(doc => {
        const job = doc.data() || {};
        const status = String(job.status || "").toUpperCase();
        const card = document.createElement("article");
        card.className = "delivery-card marketplace-dispatch-card";
        const address = job.deliveryAddress || {};
        const destination = [address.address, address.city, address.state, address.country].filter(Boolean).join(", ");
        const vendors = Array.isArray(job.vendorNames) ? job.vendorNames.join(", ") : "";
        card.innerHTML = `
            <div class="delivery-card-top">
                <div>
                    <h3>${escapeHtml(job.orderReference || doc.id)}</h3>
                    <p>Marketplace multi-vendor delivery</p>
                </div>
                <span class="status-badge">${escapeHtml(status.replace(/_/g, " "))}</span>
            </div>
            <div class="card-route">
                <div class="card-location">
                    <div class="location-dot"></div>
                    <div><strong>Vendors</strong><span>${escapeHtml(vendors || "Marketplace vendors")}</span></div>
                </div>
                <div class="card-location">
                    <div class="location-dot"></div>
                    <div><strong>Destination</strong><span>${escapeHtml(destination || "Customer delivery address")}</span></div>
                </div>
            </div>
            <div class="card-bottom">
                <span class="price">₦${formatMoney(job.deliveryFee || 0)}</span>
                ${status === "PARTNER_ASSIGNED" ? `<button type="button" class="primary-btn marketplace-start" data-job-id="${escapeHtml(doc.id)}">START DELIVERY</button>` : ""}
                ${status === "IN_TRANSIT" ? `
                    <div class="otp-row">
                        <input type="text" class="marketplace-delivery-otp" maxlength="6" inputmode="numeric" placeholder="Customer OTP" aria-label="Marketplace delivery OTP">
                        <button type="button" class="primary-btn marketplace-complete" data-job-id="${escapeHtml(doc.id)}">COMPLETE</button>
                    </div>
                ` : ""}
                ${status === "DELIVERED" ? "<strong>COMPLETED</strong>" : ""}
            </div>
        `;

        const startButton = card.querySelector(".marketplace-start");
        if (startButton) {
            startButton.addEventListener("click", async () => {
                startButton.disabled = true;
                try {
                    const start = firebase.functions().httpsCallable("markMarketplaceDeliveryInTransit");
                    await start({ jobId: doc.id });
                    showMessage("Marketplace delivery is now in transit.");
                } catch (error) {
                    console.error("Unable to start Marketplace delivery:", error);
                    showMessage(error.message || "Unable to start delivery.");
                    startButton.disabled = false;
                }
            });
        }

        const completeButton = card.querySelector(".marketplace-complete");
        if (completeButton) {
            completeButton.addEventListener("click", async () => {
                const otp = card.querySelector(".marketplace-delivery-otp").value.trim();
                if (!/^\d{6}$/.test(otp)) {
                    showMessage("Enter the six-digit OTP provided by the customer.");
                    return;
                }
                completeButton.disabled = true;
                try {
                    const complete = firebase.functions().httpsCallable("completeMarketplaceDeliveryJob");
                    await complete({ jobId: doc.id, deliveryOtp: otp });
                    showMessage("Marketplace delivery completed. Your settlement has been recorded.");
                } catch (error) {
                    console.error("Unable to complete Marketplace delivery:", error);
                    showMessage(error.message || "Unable to verify delivery completion.");
                    completeButton.disabled = false;
                }
            });
        }

        marketplaceDeliveryList.appendChild(card);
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


/*
    CREATE DELIVERY CARD
*/

function getDeliveryNavigationUrl(delivery) {
    const pickup = delivery?.pickup || {};
    const rawDestinations = Array.isArray(delivery?.destinations) && delivery.destinations.length
        ? delivery.destinations.map(item => item?.destination || item)
        : [delivery?.destination || {}];
    const last = rawDestinations[rawDestinations.length - 1] || {};
    const start = [pickup.latitude ?? pickup.lat, pickup.longitude ?? pickup.lon].map(Number);
    const end = [last.latitude ?? last.lat, last.longitude ?? last.lon].map(Number);
    if (![...start, ...end].every(Number.isFinite)) return "";
    return "https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=" +
        encodeURIComponent(start[0] + "," + start[1] + ";" + end[0] + "," + end[1]);
}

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


        ${delivery.preferredPickupTime ? `
            <p class="pickup-preference"><strong>Preferred pickup:</strong> ${escapeHtml(delivery.preferredPickupTime)}</p>
        ` : ""}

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
            ${getDeliveryNavigationUrl(delivery) ? `<a class="navigation-link" href="${getDeliveryNavigationUrl(delivery)}" target="_blank" rel="noopener">Open route map ↗</a>` : `<span class="navigation-unavailable">Map coordinates not provided</span>`}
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


        ${getDeliveryNavigationUrl(delivery) ? `<a class="navigation-link" href="${getDeliveryNavigationUrl(delivery)}" target="_blank" rel="noopener">Open route map ↗</a>` : `<p class="navigation-unavailable">Map coordinates are not available for this booking.</p>`}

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
    if (!activeDeliveryId) { showMessage("There is no active delivery."); return; }
    const input = document.getElementById("pickupOtp");
    const otp = input ? input.value.trim() : "";
    if (!/^\\d{6}$/.test(otp)) { showMessage("Enter the 6-digit pickup OTP."); return; }
    try {
        const result = await firebase.functions().httpsCallable("verifyDeliveryPickup")({ deliveryId: activeDeliveryId, pickupOtp: otp });
        if (!result.data || result.data.status !== "PICKED_UP") throw new Error("Pickup verification was not confirmed by the server.");
        input.value = "";
        showMessage("Pickup verified. The delivery is now in transit.", true);
        startGPS();
    } catch (error) { console.error("Pickup verification error:", error); showMessage(error.message || "Unable to verify pickup."); }
}

async function verifyDelivery() {
    if (!activeDeliveryId) { showMessage("There is no active delivery."); return; }
    const input = document.getElementById("deliveryOtp");
    const otp = input ? input.value.trim() : "";
    if (!/^\\d{6}$/.test(otp)) { showMessage("Enter the 6-digit delivery OTP."); return; }
    try {
        const result = await firebase.functions().httpsCallable("verifyDeliveryOtp")({ deliveryId: activeDeliveryId, deliveryOtp: otp });
        if (!result.data || result.data.verified !== true) throw new Error("Delivery OTP was not verified by the server.");
        showMessage("Delivery OTP verified. You can now complete the delivery.", true);
    } catch (error) { console.error("Delivery OTP verification error:", error); showMessage(error.message || "Unable to verify delivery OTP."); }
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
                false,

            deliveryId:
                activeDeliveryId || null

        });

    } catch (error) {

        console.error(
            "Failed to stop partner location sharing:",
            error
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

            deliveryId:
                activeDeliveryId || null,

            latitude:
                coords.latitude,

            longitude:
                coords.longitude,

            accuracy:
                coords.accuracy,

            heading:
                coords.heading,

            speed:
                coords.speed

        });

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
