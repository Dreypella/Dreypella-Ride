"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const functions = firebase.functions();
const tripList = document.getElementById("tripList");
const message = document.getElementById("driverMessage");
const activeWatches = new Map();
const lastSentAt = new Map();

function escapeText(value) {
    return String(value || "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
}

function showMessage(text) {
    message.textContent = text;
    message.style.display = "block";
}

function formatDate(value) {
    if (!value) return "To be confirmed";
    if (value.toDate) return value.toDate().toLocaleString("en-NG");
    return String(value);
}

async function loadAssignedTrips(user) {
    tripList.innerHTML = '<p class="empty">Loading assigned trips...</p>';
    try {
        const snapshot = await db.collection("trips")
            .where("driverIds", "array-contains", user.uid)
            .get();

        const assignments = [];
        snapshot.docs.forEach(doc => {
            const trip = doc.data();
            if (!["AVAILABLE", "IN_PROGRESS", "ACTIVE"].includes(String(trip.status || "").toUpperCase())) {
                return;
            }
            (Array.isArray(trip.groups) ? trip.groups : []).forEach(group => {
                if (group.driverId === user.uid) {
                    assignments.push({
                        tripId: doc.id,
                        groupId: group.groupId,
                        trip,
                        group
                    });
                }
            });
        });

        if (!assignments.length) {
            tripList.innerHTML = '<p class="empty">No trip groups have been assigned to your driver account yet. Contact Dreypella dispatch if you believe this is incorrect.</p>';
            return;
        }

        assignments.sort((a, b) => String(a.trip.travelDate || a.trip.date || "").localeCompare(String(b.trip.travelDate || b.trip.date || "")));
        tripList.replaceChildren();

        assignments.forEach(item => {
            const card = document.createElement("article");
            card.className = "trip-card";
            const route = (item.trip.fromCity || item.trip.from || "Pickup") + " → " + (item.trip.toCity || item.trip.to || "Destination");
            const key = item.tripId + "__" + item.groupId;
            card.innerHTML =
                '<h2>' + escapeText(route) + '</h2>' +
                '<div class="trip-meta">' +
                    '<div><small>Travel date</small><strong>' + escapeText(item.trip.travelDate || item.trip.date || "To be confirmed") + '</strong></div>' +
                    '<div><small>Departure</small><strong>' + escapeText(formatDate(item.trip.departureTime)) + '</strong></div>' +
                    '<div><small>Vehicle</small><strong>' + escapeText(item.group.vehicle || "Not specified") + '</strong></div>' +
                    '<div><small>Pickup point</small><strong>' + escapeText(item.group.gatheringPoint || item.group.meetingPoint || "To be confirmed") + '</strong></div>' +
                    '<div><small>Group</small><strong>' + escapeText(item.group.groupId || "") + '</strong></div>' +
                    '<div><small>Capacity</small><strong>' + escapeText(item.group.capacity || 0) + ' seats</strong></div>' +
                '</div>' +
                '<section class="passenger-location-panel"><h3>Passenger live locations</h3><p class="passenger-location-status" aria-live="polite">Passenger locations appear after they choose to share during an active journey.</p><div class="passenger-location-list"></div></section>' +
                '<div class="trip-actions">' +
                    '<button type="button" data-action="start">START LIVE LOCATION</button>' +
                    '<button type="button" data-action="stop" class="stop" hidden>STOP SHARING</button>' +
                    '<span class="tracking-status" aria-live="polite">Location sharing is off.</span>' +
                '</div>';

            const startButton = card.querySelector('[data-action="start"]');
            const stopButton = card.querySelector('[data-action="stop"]');
            const status = card.querySelector(".tracking-status");

            startButton.addEventListener("click", () => startTracking(item, key, startButton, stopButton, status));
            stopButton.addEventListener("click", () => stopTracking(item, key, startButton, stopButton, status));
            tripList.appendChild(card);
            const passengerStatus = card.querySelector(".passenger-location-status");
            const passengerList = card.querySelector(".passenger-location-list");
            async function refreshPassengerLocations() {
                try {
                    const getPassengers = functions.httpsCallable("getRideCustomerLocationsForDriver");
                    const result = await getPassengers({ tripId: item.tripId, groupId: item.groupId });
                    const data = result.data || {};
                    if (!data.tripActive) {
                        passengerStatus.textContent = "This journey has ended. Passenger location sharing is closed.";
                        passengerList.replaceChildren();
                        return;
                    }
                    const customers = Array.isArray(data.customers) ? data.customers : [];
                    passengerStatus.textContent = customers.length
                        ? "Only passengers who enabled location sharing are shown."
                        : "No passengers are currently sharing their location.";
                    passengerList.replaceChildren();
                    customers.forEach(customer => {
                        const row = document.createElement("p");
                        row.className = "passenger-location-row";
                        if (customer.isLive && Number.isFinite(customer.latitude) && Number.isFinite(customer.longitude)) {
                            const link = document.createElement("a");
                            link.href = "https://www.google.com/maps?q=" + encodeURIComponent(customer.latitude + "," + customer.longitude);
                            link.target = "_blank";
                            link.rel = "noopener";
                            link.textContent = customer.customerName + " — live location";
                            row.appendChild(link);
                        } else {
                            row.textContent = customer.customerName + " — not currently sharing";
                        }
                        passengerList.appendChild(row);
                    });
                } catch (error) {
                    console.error("Passenger location refresh error:", error);
                    passengerStatus.textContent = error.message || "Passenger locations are temporarily unavailable.";
                }
            }
            refreshPassengerLocations();
            const passengerTimer = setInterval(refreshPassengerLocations, 15000);
            window.addEventListener("beforeunload", () => clearInterval(passengerTimer));
        });
    } catch (error) {
        console.error("Driver trip loading error:", error);
        showMessage(error.message || "Unable to load assigned trips.");
        tripList.innerHTML = '<p class="empty">Assigned trips could not be loaded.</p>';
    }
}

function startTracking(item, key, startButton, stopButton, status) {
    if (!navigator.geolocation) {
        status.textContent = "This device does not support GPS location sharing.";
        return;
    }
    if (activeWatches.has(key)) return;

    startButton.disabled = true;
    status.textContent = "Requesting GPS permission...";

    const watchId = navigator.geolocation.watchPosition(async position => {
        const now = Date.now();
        if (now - (lastSentAt.get(key) || 0) < 10000) return;
        lastSentAt.set(key, now);

        try {
            const update = functions.httpsCallable("updateRideDriverLocation");
            await update({
                tripId: item.tripId,
                groupId: item.groupId,
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: position.coords.accuracy,
                speed: position.coords.speed,
                heading: position.coords.heading
            });
            status.textContent = "Live location sharing is active. Updated " + new Date().toLocaleTimeString();
            startButton.hidden = true;
            stopButton.hidden = false;
            startButton.disabled = false;
        } catch (error) {
            console.error("Ride GPS update error:", error);
            status.textContent = error.message || "Unable to share GPS location.";
            navigator.geolocation.clearWatch(watchId);
            activeWatches.delete(key);
            startButton.hidden = false;
            stopButton.hidden = true;
            startButton.disabled = false;
        }
    }, error => {
        status.textContent = error.message || "GPS permission or location is unavailable.";
        startButton.disabled = false;
        navigator.geolocation.clearWatch(watchId);
        activeWatches.delete(key);
    }, {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000
    });

    activeWatches.set(key, watchId);
}

async function stopTracking(item, key, startButton, stopButton, status) {
    const watchId = activeWatches.get(key);
    if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
    activeWatches.delete(key);
    lastSentAt.delete(key);

    stopButton.disabled = true;
    try {
        const stop = functions.httpsCallable("stopRideDriverTracking");
        await stop({ tripId: item.tripId, groupId: item.groupId });
        status.textContent = "Location sharing stopped.";
        stopButton.hidden = true;
        startButton.hidden = false;
    } catch (error) {
        console.error("Ride GPS stop error:", error);
        status.textContent = error.message || "Unable to stop location sharing.";
    } finally {
        stopButton.disabled = false;
    }
}

auth.onAuthStateChanged(async user => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    try {
        const profile = await db.collection("users").doc(user.uid).get();
        const driver = profile.exists ? profile.data() : null;
        if (!driver || String(driver.role || "").toUpperCase() !== "DRIVER" ||
            (driver.accountStatus && String(driver.accountStatus).toUpperCase() !== "ACTIVE") ||
            driver.suspended === true || driver.disabled === true) {
            showMessage("This workspace is only available to active driver accounts.");
            tripList.innerHTML = '<p class="empty">Your account does not have driver access.</p>';
            return;
        }
        document.getElementById("driverName").textContent = driver.fullName || driver.name || user.email || "Driver";
        await loadAssignedTrips(user);
    } catch (error) {
        console.error("Driver profile error:", error);
        showMessage(error.message || "Unable to verify driver account.");
    }
});

document.getElementById("logoutButton").addEventListener("click", async () => {
    for (const watchId of activeWatches.values()) navigator.geolocation.clearWatch(watchId);
    await auth.signOut();
    window.location.href = "login.html";
});

window.addEventListener("beforeunload", () => {
    for (const watchId of activeWatches.values()) navigator.geolocation.clearWatch(watchId);
});
