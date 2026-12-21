"use strict";

const auth = firebase.auth();
const functions = firebase.functions();
const bookingId = new URLSearchParams(window.location.search).get("bookingId");
const refreshButton = document.getElementById("refreshTracking");
const startShareButton = document.getElementById("startCustomerLocation");
const stopShareButton = document.getElementById("stopCustomerLocation");
const shareStatus = document.getElementById("customerLocationStatus");
let refreshTimer = null;
let locationWatchId = null;
let lastCustomerLocationSentAt = 0;
let activeUser = null;
let locationRequestInFlight = false;
let rideMap = null;
let driverMarker = null;
let mapAccuracyCircle = null;
let lastDriverPosition = null;

function initializeRideMap() {
    if (!window.L || rideMap) return;
    rideMap = L.map("rideLiveMap", { zoomControl: true }).setView([8.13, 4.24], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors"
    }).addTo(rideMap);
    window.setTimeout(() => rideMap && rideMap.invalidateSize(), 150);
}

function updateDriverMap(latitude, longitude, accuracy) {
    initializeRideMap();
    if (!rideMap) return;
    const point = [latitude, longitude];
    if (!driverMarker) {
        driverMarker = L.marker(point).addTo(rideMap).bindPopup("Your assigned driver");
        rideMap.setView(point, 16);
    } else {
        driverMarker.setLatLng(point);
        if (!lastDriverPosition || Math.abs(lastDriverPosition[0] - latitude) + Math.abs(lastDriverPosition[1] - longitude) > 0.0002) {
            rideMap.panTo(point, { animate: true, duration: 0.5 });
        }
    }
    if (mapAccuracyCircle) mapAccuracyCircle.remove();
    if (Number.isFinite(accuracy) && accuracy > 0 && accuracy < 5000) {
        mapAccuracyCircle = L.circle(point, { radius: accuracy, color: "#E31B23", fillOpacity: 0.08, weight: 1 }).addTo(rideMap);
    }
    lastDriverPosition = point;
    document.getElementById("mapFreshness").textContent = "Driver location received";
}

function showMessage(text) {
    document.getElementById("trackingMessage").textContent = text;
}

function setLive(isLive) {
    document.getElementById("liveDot").classList.toggle("live", Boolean(isLive));
    document.getElementById("trackingStatus").textContent = isLive
        ? "Driver location is live"
        : "Waiting for driver location";
}

function stopLocalLocationWatch() {
    if (locationWatchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locationWatchId);
    }
    locationWatchId = null;
    if (startShareButton) startShareButton.hidden = false;
    if (stopShareButton) stopShareButton.hidden = true;
}

async function stopCustomerSharing(showStatus = true) {
    stopLocalLocationWatch();
    if (!bookingId || !activeUser) return;
    if (stopShareButton) stopShareButton.disabled = true;
    try {
        const stop = functions.httpsCallable("stopRideCustomerTracking");
        await stop({ bookingId });
        if (showStatus && shareStatus) shareStatus.textContent = "Your live location sharing has stopped.";
    } catch (error) {
        console.error("Customer location stop error:", error);
        if (showStatus && shareStatus) shareStatus.textContent = error.message || "Unable to stop location sharing.";
    } finally {
        if (stopShareButton) stopShareButton.disabled = false;
    }
}

async function sendCustomerLocation(position) {
    if (locationRequestInFlight || !bookingId) return;
    const now = Date.now();
    if (now - lastCustomerLocationSentAt < 10000) return;
    locationRequestInFlight = true;
    lastCustomerLocationSentAt = now;
    try {
        const update = functions.httpsCallable("updateRideCustomerLocation");
        await update({
            bookingId,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy
        });
        if (shareStatus) {
            shareStatus.textContent = "Your location is being shared with the assigned driver. Last update: " + new Date().toLocaleTimeString();
        }
        if (startShareButton) startShareButton.hidden = true;
        if (stopShareButton) stopShareButton.hidden = false;
    } catch (error) {
        console.error("Customer GPS update error:", error);
        if (shareStatus) shareStatus.textContent = error.message || "Unable to share your current location.";
        stopLocalLocationWatch();
    } finally {
        locationRequestInFlight = false;
    }
}

function startCustomerSharing() {
    if (!bookingId || !activeUser) {
        if (shareStatus) shareStatus.textContent = "Sign in and open a valid ride booking to share your location.";
        return;
    }
    if (!navigator.geolocation) {
        if (shareStatus) shareStatus.textContent = "GPS location is not supported on this device.";
        return;
    }
    if (locationWatchId !== null) return;
    if (startShareButton) startShareButton.disabled = true;
    if (shareStatus) shareStatus.textContent = "Requesting location permission...";
    locationWatchId = navigator.geolocation.watchPosition(
        sendCustomerLocation,
        error => {
            if (shareStatus) shareStatus.textContent = error.message || "Location permission or GPS is unavailable.";
            stopLocalLocationWatch();
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    if (startShareButton) startShareButton.disabled = false;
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
            document.getElementById("mapFreshness").textContent = "No active driver location";
            if (data.message && /no longer active|completed|cancelled/i.test(data.message)) {
                await stopCustomerSharing(false);
                if (shareStatus) shareStatus.textContent = "This ride has ended. Location sharing is closed.";
            }
            return;
        }

        setLive(data.isLive);
        showMessage(data.message || "Waiting for the next driver location update.");
        if (data.isLive && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
            document.getElementById("coordinates").textContent = data.latitude.toFixed(5) + ", " + data.longitude.toFixed(5);
            updateDriverMap(data.latitude, data.longitude, data.accuracy);
            document.getElementById("lastUpdated").textContent = data.lastUpdated
                ? "Last updated " + new Date(data.lastUpdated).toLocaleTimeString()
                : "Location received.";
        } else {
            document.getElementById("coordinates").textContent = "Not currently available";
            document.getElementById("mapFreshness").textContent = "Waiting for driver location";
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
    activeUser = user;
    initializeRideMap();
    refreshLocation();
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(refreshLocation, 15000);
});

if (startShareButton) startShareButton.addEventListener("click", startCustomerSharing);
if (stopShareButton) stopShareButton.addEventListener("click", () => stopCustomerSharing(true));
refreshButton.addEventListener("click", refreshLocation);
window.addEventListener("beforeunload", () => {
    if (refreshTimer) clearInterval(refreshTimer);
    stopLocalLocationWatch();
    if (rideMap) rideMap.remove();
});
