/* =========================================
   DREYPELLA RIDE BOOKING SYSTEM
   ========================================= */


/* FIREBASE */

const auth = firebase.auth();

const db = firebase.firestore();


/* =========================================
   ELEMENTS
   ========================================= */

const fromLocation =
    document.getElementById("fromLocation");

const toLocation =
    document.getElementById("toLocation");

const travelDate =
    document.getElementById("travelDate");

const preferredTime =
    document.getElementById("preferredTime");

const findTripsButton =
    document.getElementById("findTripsButton");

const journeyMessage =
    document.getElementById("journeyMessage");

const tripResults =
    document.getElementById("tripResults");

const tripList =
    document.getElementById("tripList");

const requestRideButton =
    document.getElementById("requestRideButton");

const bookingSection =
    document.getElementById("bookingSection");

const selectedTrip =
    document.getElementById("selectedTrip");

const bookingForm =
    document.getElementById("bookingForm");

const passengerName =
    document.getElementById("passengerName");

const passengerPhone =
    document.getElementById("passengerPhone");

const seatCount =
    document.getElementById("seatCount");

const totalFare =
    document.getElementById("totalFare");

const bookingMessage =
    document.getElementById("bookingMessage");


const tripGroupSection =
    document.getElementById("tripGroupSection");

const tripGroup =
    document.getElementById("tripGroup");


let availableTrips = [];

let selectedTripData = null;


/* =========================================
   CANONICAL RIDE ROUTE
   ========================================= */

function normalizeRideLocation(value) {

    const normalized =
        String(value || "")
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " ");

    return normalized;

}


function normalizeRideRoute(fromCity, toCity) {

    return (
        normalizeRideLocation(fromCity) +
        "->" +
        normalizeRideLocation(toCity)
    );

}


/* =========================================
   SUPPORTED LOCATIONS
   ========================================= */

const supportedLocations = [

    "Ogbomosho",
    "Iseyin",
    "Oyo",
    "Ibadan",
    "Lagos",
    "Ilorin"

];


/* =========================================
   SET MINIMUM DATE
   ========================================= */

function setMinimumDate() {

    const today =
        new Date();


    const year =
        today.getFullYear();


    const month =
        String(
            today.getMonth() + 1
        ).padStart(
            2,
            "0"
        );


    const day =
        String(
            today.getDate()
        ).padStart(
            2,
            "0"
        );


    const dateString =
        `${year}-${month}-${day}`;


    travelDate.min =
        dateString;


    /*
     * Travel date is an optional suggestion for
     * custom journey requests. Keep the minimum
     * date constraint without forcing a value.
     */

}


setMinimumDate();


/* =========================================
   FIND AVAILABLE TRIPS
   ========================================= */

findTripsButton.addEventListener(
    "click",
    function () { console.log("DREYPELLA CHECK AVAILABILITY CLICKED"); findTrips(); }
);


async function findTrips() {

    clearMessage(
        journeyMessage
    );


    const from =
        fromLocation.value.trim();


    const to =
        toLocation.value.trim();


    const date =
        travelDate.value;


    const time =
        preferredTime.value;




    /* SAME LOCATION */

    if (from === to) {

        showMessage(
            journeyMessage,
            "Departure and destination cannot be the same.",
            "error"
        );

        return;

    }


    /* TIME IS OPTIONAL */

    const suggestedTime =
        time || "";



    /* PREVENT PAST DATE WHEN A DATE IS SUGGESTED */

    if (date) {

        const selectedDate =
            new Date(
                date + "T00:00:00"
            );

        const today =
            new Date();

        today.setHours(
            0,
            0,
            0,
            0
        );

        if (selectedDate < today) {

            showMessage(
                journeyMessage,
                "Please select today or a future date.",
                "error"
            );

            return;

        }

    }


    findTripsButton.disabled =
        true;


    findTripsButton.textContent =
        "CHECKING...";


    try {

        /*
         * Look for trips published
         * by the administrator.
         *
         * IMPORTANT:
         *
         * If none exists, this is NOT
         * treated as an error.
         *
         * The customer can still
         * request the journey.
         */


        const routeKey =
            normalizeRideRoute(
                from,
                to
            );


        /*
         * New trips use canonical routeKey.
         * Date/time remain suggestions only.
         */
        const routeSnapshot =
            await db
                .collection("trips")
                .where(
                    "routeKey",
                    "==",
                    routeKey
                )
                .get();


        /*
         * Keep compatibility with older trips
         * that do not yet contain routeKey.
         */
        const legacySnapshot =
            await db
                .collection("trips")
                .where(
                    "fromCity",
                    "==",
                    from
                )
                .where(
                    "toCity",
                    "==",
                    to
                )
                .where(
                    "status",
                    "==",
                    "AVAILABLE"
                )
                .get();


        const tripDocs =
            new Map();


        routeSnapshot.forEach(
            function(doc) {

                const trip =
                    doc.data();

                if (
                    trip.status ===
                    "AVAILABLE"
                ) {

                    tripDocs.set(
                        doc.id,
                        doc
                    );

                }

            }
        );


        legacySnapshot.forEach(
            function(doc) {

                tripDocs.set(
                    doc.id,
                    doc
                );

            }
        );


        availableTrips = [];


        tripDocs.forEach(
            function(doc) {

                const trip =
                    doc.data();


                /*
                 * Customer date/time are only suggestions.
                 * Admin decides the actual trip schedule.
                 *
                 * Therefore an AVAILABLE trip matching
                 * the route is shown regardless of the
                 * customer's suggested date/time.
                 */

                availableTrips.push({

                    id: doc.id,

                    ...trip

                });

            }
        );


        displayTrips();


    }
    catch(error) {

        console.error(
            "Trip search error:",
            error
        );


        /*
         * Even if the trip collection
         * cannot be queried, allow the
         * customer to make a request.
         */


        availableTrips = [];


        displayTrips();


        showMessage(
            journeyMessage,
            "No scheduled trip found. You can still request this journey.",
            "success"
        );

    }
    finally {

        findTripsButton.disabled =
            false;

        findTripsButton.textContent =
            "CHECK AVAILABILITY";

    }

}


/* =========================================
   DISPLAY TRIPS
   ========================================= */

function displayTrips() {

    tripList.innerHTML = "";


    tripResults.classList.remove(
        "hidden"
    );


    if (
        availableTrips.length === 0
    ) {

        tripList.innerHTML = `

            <div class="journey-card">

                <div class="empty-state">

                    <h3>
                        No scheduled trip yet
                    </h3>

                    <p>
                        You can still request this journey.
                        Dreypella Ride will confirm the
                        trip details with you.
                    </p>

                </div>

            </div>

        `;


        requestRideButton.classList.remove(
            "hidden"
        );


        showRequestForm();

        return;

    }


    availableTrips.forEach(
        function(trip) {

            const card =
                createTripCard(
                    trip
                );


            tripList.appendChild(
                card
            );

        }
    );


    requestRideButton.classList.remove(
        "hidden"
    );

}


/* =========================================
   CREATE TRIP CARD
   ========================================= */

function createTripCard(trip) {

    const card =
        document.createElement(
            "div"
        );


    card.className =
        "trip-card";


    const fare =
        Number(
            trip.fare || 0
        );


    const seats =
        Number(
            trip.availableSeats || 0
        );


    card.innerHTML = `

        <div class="trip-top">

            <div class="trip-route">

                ${escapeHTML(
                    trip.fromCity
                )}

                <span>→</span>

                ${escapeHTML(
                    trip.toCity
                )}

            </div>


            <div class="trip-price">

                ₦${formatMoney(fare)}

            </div>

        </div>


        <div class="trip-details">


            <div class="trip-detail">

                <small>
                    Gathering Point
                </small>

                <strong>
                    ${escapeHTML(
                        trip.gatheringPoint ||
                        "To be confirmed"
                    )}
                </strong>

            </div>


            <div class="trip-detail">

                <small>
                    Final Destination
                </small>

                <strong>
                    ${escapeHTML(
                        trip.finalDestination ||
                        trip.toCity
                    )}
                </strong>

            </div>


            <div class="trip-detail">

                <small>
                    Departure
                </small>

                <strong>
                    ${formatDateTime(
                        trip.departureTime,
                        trip.travelDate,
                        trip.departureTimeText
                    )}
                </strong>

            </div>


            <div class="trip-detail">

                <small>
                    Available Seats
                </small>

                <strong>
                    ${seats}
                </strong>

            </div>


        </div>


        <button
            type="button"
            class="select-trip">

            SELECT THIS TRIP

        </button>

    `;


    const button =
        card.querySelector(
            ".select-trip"
        );


    button.addEventListener(
        "click",
        function(event) {

            event.stopPropagation();

            selectTrip(
                trip
            );

        }
    );


    return card;

}


/* =========================================
   SELECT ADMIN TRIP
   ========================================= */

function selectTrip(trip) {

    selectedTripData =
        trip;


    displayTripGroups(
        trip
    );


    const fare =
        Number(
            trip.fare || 0
        );


    selectedTrip.innerHTML = `

        <h3>

            ${escapeHTML(
                trip.fromCity
            )}

            →

            ${escapeHTML(
                trip.toCity
            )}

        </h3>


        <div class="selected-row">

            <span>
                Gathering Point
            </span>

            <strong>
                ${escapeHTML(
                    trip.gatheringPoint ||
                    "To be confirmed"
                )}
            </strong>

        </div>


        <div class="selected-row">

            <span>
                Final Destination
            </span>

            <strong>
                ${escapeHTML(
                    trip.finalDestination ||
                    trip.toCity
                )}
            </strong>

        </div>


        <div class="selected-row">

            <span>
                Departure
            </span>

            <strong>
                ${formatDateTime(
                    trip.departureTime,
                    trip.travelDate,
                    trip.departureTimeText
                )}
            </strong>

        </div>


        <div class="selected-row">

            <span>
                Fare
            </span>

            <strong>
                ₦${formatMoney(fare)}
            </strong>

        </div>

    `;


    totalFare.textContent =
        "₦" +
        formatMoney(fare);


    bookingSection.classList.remove(
        "hidden"
    );


    bookingSection.scrollIntoView({
        behavior: "smooth"
    });

}


/* =========================================
   TRIP GROUP SELECTION
   ========================================= */

function buildGroupLabel(group) {

    const gatheringPoint =
        group.gatheringPoint ||
        "Gathering point to be confirmed";

    const vehicle =
        group.vehicle ||
        "Vehicle to be confirmed";

    const availableSeats =
        Number(
            group.availableSeats ??
            group.capacity ??
            0
        );

    return (
        gatheringPoint +
        " • " +
        vehicle +
        " • " +
        availableSeats +
        " seats available"
    );

}


function updateSeatOptions(maxSeats) {

    if (!seatCount) {
        return;
    }

    const normalizedMax =
        Math.min(
            8,
            Math.max(
                0,
                Number(maxSeats) || 0
            )
        );

    const currentValue =
        Number(
            seatCount.value || 1
        );

    seatCount.innerHTML = "";

    for (
        let seats = 1;
        seats <= normalizedMax;
        seats++
    ) {

        const option =
            document.createElement(
                "option"
            );

        option.value =
            String(seats);

        option.textContent =
            seats === 1
                ? "1 Seat"
                : seats + " Seats";

        seatCount.appendChild(
            option
        );

    }

    if (normalizedMax === 0) {

        const option =
            document.createElement(
                "option"
            );

        option.value = "0";
        option.textContent = "No seats available";
        option.selected = true;

        seatCount.appendChild(
            option
        );

        return;
    }

    seatCount.value =
        String(
            Math.min(
                Math.max(
                    1,
                    currentValue
                ),
                normalizedMax
            )
        );

    updateTotalFare();

}


function getSelectedTripGroup() {

    if (
        !selectedTripData ||
        !Array.isArray(
            selectedTripData.groups
        )
    ) {
        return null;
    }

    const groupId =
        tripGroup
            ? String(
                tripGroup.value || ""
            )
            : "";

    return (
        selectedTripData.groups.find(
            group =>
                String(
                    group.groupId || ""
                ) === groupId
        ) ||
        null
    );

}


function syncSeatOptionsToTripGroup() {

    if (!selectedTripData) {
        return;
    }

    const selectedGroup =
        getSelectedTripGroup();

    if (selectedGroup) {

        updateSeatOptions(
            Number(
                selectedGroup.availableSeats ??
                selectedGroup.capacity ??
                0
            )
        );

        return;
    }

    if (
        Array.isArray(
            selectedTripData.groups
        ) &&
        selectedTripData.groups.length > 1
    ) {
        updateSeatOptions(0);
        return;
    }

    const tripAvailableSeats =
        selectedTripData.availableSeats == null
            ? 8
            : Number(
                selectedTripData.availableSeats
            );

    updateSeatOptions(
        tripAvailableSeats
    );

}


function displayTripGroups(trip) {

    if (
        !tripGroupSection ||
        !tripGroup
    ) {

        return;

    }


    tripGroup.innerHTML = "";


    const groups =
        Array.isArray(trip.groups)
            ? trip.groups
            : [];


    /*
     * Legacy trip without groups.
     * Cloud Function handles this as DEFAULT.
     */

    if (
        groups.length === 0
    ) {

        tripGroupSection.classList.add(
            "hidden"
        );

        const legacyAvailableSeats =
            trip.availableSeats == null
                ? 8
                : Number(
                    trip.availableSeats
                );

        updateSeatOptions(
            legacyAvailableSeats
        );

        return;

    }


    /*
     * One group:
     * automatically select it.
     */

    if (
        groups.length === 1
    ) {

        const group =
            groups[0];

        const option =
            document.createElement(
                "option"
            );

        option.value =
            String(
                group.groupId || ""
            );

        option.textContent =
            buildGroupLabel(
                group
            );

        tripGroup.appendChild(
            option
        );

        tripGroup.value =
            option.value;

        tripGroupSection.classList.add(
            "hidden"
        );

        syncSeatOptionsToTripGroup();

        return;

    }


    /*
     * Multiple groups:
     * customer must choose.
     */

    const placeholder =
        document.createElement(
            "option"
        );

    placeholder.value =
        "";

    placeholder.textContent =
        "Select gathering point and vehicle";

    placeholder.selected =
        true;

    tripGroup.appendChild(
        placeholder
    );


    groups.forEach(
        function(group) {

            const option =
                document.createElement(
                    "option"
                );

            option.value =
                String(
                    group.groupId || ""
                );

            option.textContent =
                buildGroupLabel(
                    group
                );

            tripGroup.appendChild(
                option
            );

        }
    );


    tripGroupSection.classList.remove(
        "hidden"
    );

    syncSeatOptionsToTripGroup();

}


if (tripGroup) {

    tripGroup.addEventListener(
        "change",
        syncSeatOptionsToTripGroup
    );

}


/* =========================================
   REQUEST JOURNEY WITHOUT TRIP
   ========================================= */

requestRideButton.addEventListener(
    "click",
    function() {

        selectedTripData =
            null;


        if (tripGroupSection) {

            tripGroupSection.classList.add(
                "hidden"
            );

        }


        if (tripGroup) {

            tripGroup.innerHTML = `
                <option value="">
                    Select gathering point and vehicle
                </option>
            `;

        }

        updateSeatOptions(8);


        selectedTrip.innerHTML = `

            <h3>
                Journey Request
            </h3>


            <div class="selected-row">

                <span>
                    From
                </span>

                <strong>
                    ${escapeHTML(
                        fromLocation.value
                    )}
                </strong>

            </div>


            <div class="selected-row">

                <span>
                    To
                </span>

                <strong>
                    ${escapeHTML(
                        toLocation.value
                    )}
                </strong>

            </div>


            <div class="selected-row">

                <span>
                    Travel Date
                </span>

                <strong>
                    ${formatReadableDate(
                        travelDate.value
                    )}
                </strong>

            </div>


            <div class="selected-row">

                <span>
                    Preferred Time
                </span>

                <strong>
                    ${formatTime(
                        preferredTime.value
                    )}
                </strong>

            </div>

        `;


        totalFare.textContent =
            "To be confirmed";


        bookingSection.classList.remove(
            "hidden"
        );


        bookingSection.scrollIntoView({
            behavior: "smooth"
        });

    }
);


/* =========================================
   SHOW REQUEST FORM
   ========================================= */

function showRequestForm() {

    selectedTripData =
        null;


    if (tripGroupSection) {

        tripGroupSection.classList.add(
            "hidden"
        );

    }


    if (tripGroup) {

        tripGroup.innerHTML = `
            <option value="">
                Select gathering point and vehicle
            </option>
        `;

    }


    selectedTrip.innerHTML = `

        <h3>
            Journey Request
        </h3>


        <div class="selected-row">

            <span>
                From
            </span>

            <strong>
                ${escapeHTML(
                    fromLocation.value
                )}
            </strong>

        </div>


        <div class="selected-row">

            <span>
                To
            </span>

            <strong>
                ${escapeHTML(
                    toLocation.value
                )}
            </strong>

        </div>


        <div class="selected-row">

            <span>
                Travel Date
            </span>

            <strong>
                ${formatReadableDate(
                    travelDate.value
                )}
            </strong>

        </div>


        <div class="selected-row">

            <span>
                Preferred Time
            </span>

            <strong>
                ${formatTime(
                    preferredTime.value
                )}
            </strong>

        </div>

    `;


    totalFare.textContent =
        "To be confirmed";


    bookingSection.classList.remove(
        "hidden"
    );

}


/* =========================================
   SEAT COUNT
   ========================================= */

seatCount.addEventListener(
    "change",
    updateTotalFare
);


function updateTotalFare() {

    if (
        !selectedTripData
    ) {

        totalFare.textContent =
            "To be confirmed";

        return;

    }


    const fare =
        Number(
            selectedTripData.fare || 0
        );


    const seats =
        Number(
            seatCount.value || 1
        );


    totalFare.textContent =
        "₦" +
        formatMoney(
            fare * seats
        );

}


/* =========================================
   SUBMIT BOOKING
   ========================================= */

bookingForm.addEventListener(
    "submit",
    submitBooking
);


async function submitBooking(event) {

    event.preventDefault();

    clearMessage(
        bookingMessage
    );

    const user =
        auth.currentUser;

    if (!user) {

        showMessage(
            bookingMessage,
            "Please login before booking a ride.",
            "error"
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

    const name =
        passengerName.value.trim();

    const phone =
        passengerPhone.value.trim();

    const seats =
        Number(
            seatCount.value
        );

    const from =
        fromLocation.value;

    const to =
        toLocation.value;

    const date =
        travelDate.value;

    const time =
        preferredTime.value;

    if (
        !name ||
        !phone
    ) {

        showMessage(
            bookingMessage,
            "Please enter your passenger details.",
            "error"
        );

        return;

    }

    if (
        !from ||
        !to
    ) {

        showMessage(
            bookingMessage,
            "Please complete your journey details.",
            "error"
        );

        return;

    }

    if (
        from === to
    ) {

        showMessage(
            bookingMessage,
            "Departure and destination cannot be the same.",
            "error"
        );

        return;

    }

    if (
        !Number.isInteger(seats) ||
        seats < 1 ||
        seats > 8
    ) {

        showMessage(
            bookingMessage,
            "Seat count must be between 1 and 8.",
            "error"
        );

        return;

    }

    if (
        selectedTripData &&
        Array.isArray(
            selectedTripData.groups
        ) &&
        selectedTripData.groups.length > 1 &&
        !getSelectedTripGroup()
    ) {

        showMessage(
            bookingMessage,
            "Please select a gathering point and vehicle before booking.",
            "error"
        );

        return;

    }

    if (
        selectedTripData
    ) {

        const selectedGroup =
            Array.isArray(
                selectedTripData.groups
            )
                ? selectedTripData.groups.find(
                    group =>
                        String(
                            group.groupId ||
                            ""
                        ) ===
                        String(
                            tripGroup
                                ? tripGroup.value
                                : ""
                        )
                )
                : null;

        const availableSeats =
            selectedGroup
                ? Number(
                    selectedGroup.availableSeats ??
                    selectedGroup.capacity ??
                    0
                )
                : Number(
                    selectedTripData.availableSeats ||
                    0
                );

        if (
            seats > availableSeats
        ) {

            showMessage(
                bookingMessage,
                "There are not enough seats available in the selected group.",
                "error"
            );

            return;

        }

    }

    const submitButton =
        bookingForm.querySelector(
            "button[type='submit']"
        );

    submitButton.disabled =
        true;

    submitButton.textContent =
        "SUBMITTING...";

    try {

        /*
         * SCHEDULED TRIP
         *
         * The Cloud Function is the
         * authoritative booking flow.
         *
         * It validates the trip and group,
         * assigns seats, creates expiring
         * seat holds and stores the pending
         * booking in one transaction.
         */

        if (
            selectedTripData
        ) {

            const functions =
                firebase.app().functions("us-central1");

            const createRideBooking =
                functions.httpsCallable(
                    "createRideBooking"
                );

            const selectedGroupId = tripGroup ? tripGroup.value : "";
            const requestStorageKey =
                "dreypellaRideBookingRequestId:" +
                selectedTripData.id +
                ":" +
                (selectedGroupId || "DEFAULT");

            let checkoutRequestId = sessionStorage.getItem(requestStorageKey);
            if (!checkoutRequestId) {
                checkoutRequestId = "ride-" + Date.now() + "-" + Math.random().toString(36).slice(2, 14);
                sessionStorage.setItem(requestStorageKey, checkoutRequestId);
            }

            const result =
                await createRideBooking({

                    checkoutRequestId,

                    tripId:
                        selectedTripData.id,

                    groupId:
                        selectedGroupId,

                    passengerName:
                        name,

                    passengerPhone:
                        phone,

                    seats:
                        seats

                });

            const response =
                result.data ||
                {};

            if (
                response.success !== true
            ) {

                throw new Error(
                    response.message ||
                    "Unable to create ride booking."
                );

            }

            showMessage(
                bookingMessage,
                "Ride booking created. Continue to payment.",
                "success"
            );

            setTimeout(
                function() {

                    window.location.href =
                        "checkout.html?bookingId=" +
                        encodeURIComponent(
                            response.bookingId
                        );

                },
                1200
            );

            return;

        }


        /*
         * CUSTOM JOURNEY REQUEST
         *
         * No scheduled trip exists,
         * so keep the existing request
         * flow for customer requests.
         */

        const functions =
            firebase.app().functions("us-central1");

        const createCustomRideRequest =
            functions.httpsCallable(
                "createCustomRideRequest"
            );

        const response =
            await createCustomRideRequest({

                bookingReference:
                    generateBookingReference(),

                passengerName:
                    name,

                passengerPhone:
                    phone,

                fromCity:
                    from,

                toCity:
                    to,

                travelDate:
                    date,

                preferredTime:
                    time,

                seats:
                    seats

            });

        if (
            !response.data ||
            response.data.success !== true
        ) {
            throw new Error(
                "Unable to submit ride request."
            );
        }


        showMessage(
            bookingMessage,
            "Ride request sent. Dreypella Ride will confirm the trip details.",
            "success"
        );

        setTimeout(
            function() {

                window.location.href =
                    "customer-dashboard.html";

            },
            1200
        );

    }
    catch(error) {

        const callableCode = String(error && error.code || "")
            .replace(/^functions\\//, "")
            .toLowerCase();

        console.error("Ride booking submission failed", {
            code: callableCode || "unknown",
            message: error && error.message || "No error message returned",
            details: error && error.details || null,
            selectedTripId: selectedTripData && selectedTripData.id || null,
            hasAuthenticatedUser: Boolean(auth.currentUser)
        }, error);

        const bookingErrorMessages = {
            unauthenticated: "Your session has expired. Please sign in again before booking.",
            "permission-denied": "Your account is not permitted to complete this booking. Please contact support.",
            "not-found": "This trip could not be found. Refresh the trip list and try again.",
            "failed-precondition": "This trip or seat selection is no longer available. Please check availability again.",
            "resource-exhausted": "This trip is receiving too many requests. Please wait a moment and try again.",
            unavailable: "The booking service is temporarily unavailable. Please try again shortly.",
            "deadline-exceeded": "The booking request took too long. Please try again.",
            internal: "The booking service encountered an error. Your request was not confirmed. Please try again or contact support."
        };

        const userMessage = bookingErrorMessages[callableCode] ||
            (error && error.message && !/^internal$/i.test(error.message)
                ? error.message
                : "We could not complete your ride booking. Please try again.");

        showMessage(
            bookingMessage,
            userMessage,
            "error"
        );

    }
    finally {

        submitButton.disabled =
            false;

        submitButton.textContent =
            "SUBMIT RIDE REQUEST";

    }

}


/* =========================================
   BOOKING REFERENCE
   ========================================= */

function generateBookingReference() {

    const random =
        Math.random()
            .toString(36)
            .substring(
                2,
                8
            )
            .toUpperCase();


    return (
        "DR-" +
        Date.now()
            .toString()
            .slice(-6) +
        "-" +
        random
    );

}


/* =========================================
   MONEY
   ========================================= */

function formatMoney(amount) {

    return Number(
        amount
    ).toLocaleString(
        "en-NG",
        {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        }
    );

}


/* =========================================
   DATE
   ========================================= */

function formatDateForInput(date) {

    const year =
        date.getFullYear();


    const month =
        String(
            date.getMonth() + 1
        ).padStart(
            2,
            "0"
        );


    const day =
        String(
            date.getDate()
        ).padStart(
            2,
            "0"
        );


    return (
        year +
        "-" +
        month +
        "-" +
        day
    );

}


/* =========================================
   READABLE DATE
   ========================================= */

function formatReadableDate(value) {

    if (!value) {

        return "Not selected";

    }


    const date =
        new Date(
            value + "T00:00:00"
        );


    return date.toLocaleDateString(
        "en-NG",
        {
            day: "numeric",
            month: "short",
            year: "numeric"
        }
    );

}


/* =========================================
   TIME
   ========================================= */

function formatTime(value) {

    if (!value) {

        return "Not selected";

    }


    const parts =
        value.split(":");


    let hour =
        Number(parts[0]);


    const minute =
        parts[1];


    const period =
        hour >= 12
            ? "PM"
            : "AM";


    hour =
        hour % 12 || 12;


    return (
        hour +
        ":" +
        minute +
        " " +
        period
    );

}


/* =========================================
   DATETIME
   ========================================= */

function formatDateTime(
    timestamp,
    travelDate,
    departureTimeText
) {

    if (
        timestamp &&
        timestamp.toDate
    ) {

        return timestamp
            .toDate()
            .toLocaleString(
                "en-NG",
                {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit"
                }
            );

    }


    if (
        travelDate
    ) {

        return (
            formatReadableDate(
                travelDate
            ) +
            (
                departureTimeText
                    ? " • " +
                      departureTimeText
                    : ""
            )
        );

    }


    return "To be confirmed";

}


/* =========================================
   MESSAGE
   ========================================= */

function showMessage(
    element,
    message,
    type
) {

    element.textContent =
        message;

    element.className =
        "message " +
        type;

}


function clearMessage(element) {

    element.textContent =
        "";

    element.className =
        "message";

}


/* =========================================
   HTML SECURITY
   ========================================= */

function escapeHTML(value) {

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
   DIRECT TRIP LINK
   ========================================= */

async function loadTripFromURL() {

    const params =
        new URLSearchParams(
            window.location.search
        );

    const tripId =
        params.get("tripId");

    if (!tripId) {

        return;

    }

    try {

        const tripSnapshot =
            await db
                .collection("trips")
                .doc(tripId)
                .get();

        if (
            !tripSnapshot.exists
        ) {

            showMessage(
                journeyMessage,
                "This trip is no longer available.",
                "error"
            );

            return;

        }

        const trip =
            tripSnapshot.data();

        if (
            trip.status !== "AVAILABLE"
        ) {

            showMessage(
                journeyMessage,
                "This trip is no longer available for booking.",
                "error"
            );

            return;

        }

        const from =
            trip.fromCity ||
            trip.from ||
            "";

        const to =
            trip.toCity ||
            trip.to ||
            "";

        fromLocation.value =
            from;

        toLocation.value =
            to;

        if (
            trip.travelDate
        ) {

            travelDate.value =
                trip.travelDate;

        }

        if (
            trip.departureTime &&
            !preferredTime.value
        ) {

            preferredTime.value =
                trip.departureTime;

        }

        availableTrips = [
            {
                id: tripSnapshot.id,
                ...trip
            }
        ];

        displayTrips();

        selectTrip(
            {
                id: tripSnapshot.id,
                ...trip
            }
        );

    }
    catch(error) {

        console.error(
            "Direct trip loading error:",
            error
        );

        showMessage(
            journeyMessage,
            "Unable to load this trip. Please try again.",
            "error"
        );

    }

}

loadTripFromURL();
