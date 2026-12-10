"use strict";

const auth = firebase.auth();
const functions = firebase.functions();
const bookingId = new URLSearchParams(window.location.search).get("bookingId");
const refreshButton = document.getElementById("refreshTracking");
let refreshTimer = null;

function showMessage(text) {
    document.getElementById("trackingMessage").textContent = text;
}

function setLive(isLive) {
    document.getElementById("liveDot").classList.toggle("live", Boolean(isLive));
    document.getElementById("trackingStatus").textContent = isLive
        ? "Driver location is live"
        : "Waiting for driver location";
}

async function refreshLocation() {
    if (!bookingId) {
        showMessage("A ride booking reference is missing.");
        setLive(false);
        return;
    }

    refreshButton.disabled = true;
    try {
        const getLocation = functions.httpsCallable("getRideDriverLocation");
        const result = await getLocation({ bookingId });
        const data = result.data || {};

        if (data.pickup) document.getElementById("pickup").textContent = data.pickup;
        if (data.destination) document.getElementById("destination").textContent = data.destination;

        if (data.driverName) document.getElementById("driverName").textContent = data.driverName;
        if (data.vehicle) document.getElementById("vehicle").textContent = data.vehicle;

        if (!data.trackingAvailable) {
            setLive(false);
            showMessage(data.message || "Live tracking is not available for this booking yet.");
            document.getElementById("coordinates").textContent = "Not available";
            document.getElementById("mapLink").hidden = true;
            return;
        }

        setLive(data.isLive);
        showMessage(data.message || "Waiting for the next driver location update.");

        if (data.isLive && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
            document.getElementById("coordinates").textContent =
                data.latitude.toFixed(5) + ", " + data.longitude.toFixed(5);
            const mapLink = document.getElementById("mapLink");
            mapLink.href = "https://www.google.com/maps?q=" + encodeURIComponent(data.latitude + "," + data.longitude);
            mapLink.hidden = false;
            document.getElementById("lastUpdated").textContent = data.lastUpdated
                ? "Last updated " + new Date(data.lastUpdated).toLocaleTimeString()
                : "Location received.";
        } else {
            document.getElementById("coordinates").textContent = "Not currently available";
            document.getElementById("mapLink").hidden = true;
            document.getElementById("lastUpdated").textContent = data.lastUpdated
                ? "Last update " + new Date(data.lastUpdated).toLocaleTimeString()
                : "Waiting for driver location sharing.";
        }
    } catch (error) {
        console.error("Ride tracking error:", error);
        setLive(false);
        showMessage(error.message || "Unable to load ride tracking. Please try again.");
    } finally {
        refreshButton.disabled = false;
    }
}

auth.onAuthStateChanged(user => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    refreshLocation();
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(refreshLocation, 15000);
});

refreshButton.addEventListener("click", refreshLocation);
window.addEventListener("beforeunload", () => {
    if (refreshTimer) clearInterval(refreshTimer);
});
