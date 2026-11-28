const auth = firebase.auth();
const db = firebase.firestore();
const messageBox = document.getElementById("profileMessage");
const form = document.getElementById("pickupForm");
const saveButton = document.getElementById("savePickupButton");
const locationButton = document.getElementById("useLocationButton");
const locationHint = document.getElementById("locationHint");

function showMessage(message, type) {
    messageBox.textContent = message;
    messageBox.className = "message show " + type;
}

function setField(id, value) {
    document.getElementById(id).value = value == null ? "" : value;
}

auth.onAuthStateChanged(async user => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    try {
        const [userSnapshot, vendorSnapshot] = await Promise.all([
            db.collection("users").doc(user.uid).get(),
            db.collection("vendors").doc(user.uid).get()
        ]);
        const profile = userSnapshot.exists ? userSnapshot.data() || {} : {};
        const vendor = vendorSnapshot.exists ? vendorSnapshot.data() || {} : {};
        if (String(profile.role || "").toUpperCase() !== "VENDOR" || profile.partnerAgreementAccepted !== true || String(profile.agreementRole || "").toUpperCase() !== "VENDOR") {
            showMessage("This page is available to registered vendor accounts with an accepted partner agreement.", "error");
            form.querySelectorAll("input,textarea,button").forEach(control => control.disabled = true);
            return;
        }
        if (!vendorSnapshot.exists || String(vendor.status || "").toUpperCase() !== "APPROVED") {
            showMessage("Your vendor account must be approved before you can save a pickup location.", "error");
            form.querySelectorAll("input,textarea,button").forEach(control => control.disabled = true);
            return;
        }
        const pickup = vendor.pickupLocation || {};
        setField("addressLine", pickup.addressLine);
        setField("landmark", pickup.landmark);
        setField("city", pickup.city);
        setField("state", pickup.state);
        setField("country", pickup.country || "Nigeria");
        setField("contactName", pickup.contactName || profile.name);
        setField("contactPhone", pickup.contactPhone || profile.phone);
        setField("latitude", pickup.latitude);
        setField("longitude", pickup.longitude);
        setField("instructions", pickup.instructions);
        if (vendor.pickupLocationStatus === "VERIFIED") {
            showMessage("Pickup details are saved. Field validation passed; this is not a physical location inspection.", "success");
        }
    } catch (error) {
        console.error("Vendor pickup profile load failed:", error);
        showMessage(error.message || "Unable to load your pickup profile.", "error");
    }
});

locationButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
        showMessage("This browser does not provide location access. Enter the coordinates manually.", "error");
        return;
    }
    locationButton.disabled = true;
    locationHint.textContent = "Getting your current position...";
    navigator.geolocation.getCurrentPosition(position => {
        setField("latitude", position.coords.latitude.toFixed(7));
        setField("longitude", position.coords.longitude.toFixed(7));
        locationHint.textContent = "GPS coordinates filled. Confirm that you are physically at your store.";
        locationButton.disabled = false;
    }, error => {
        locationHint.textContent = "Location access failed. Check browser permission or enter coordinates manually.";
        showMessage(error.message || "Unable to get your current location.", "error");
        locationButton.disabled = false;
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
});

form.addEventListener("submit", async event => {
    event.preventDefault();
    const user = auth.currentUser;
    if (!user) {
        showMessage("Please sign in again.", "error");
        return;
    }
    const data = {
        addressLine: document.getElementById("addressLine").value.trim(),
        landmark: document.getElementById("landmark").value.trim(),
        city: document.getElementById("city").value.trim(),
        state: document.getElementById("state").value.trim(),
        country: document.getElementById("country").value.trim(),
        contactName: document.getElementById("contactName").value.trim(),
        contactPhone: document.getElementById("contactPhone").value.trim(),
        latitude: document.getElementById("latitude").value.trim(),
        longitude: document.getElementById("longitude").value.trim(),
        instructions: document.getElementById("instructions").value.trim()
    };
    if (data.latitude === "" || data.longitude === "" || !Number.isFinite(Number(data.latitude)) || !Number.isFinite(Number(data.longitude))) {
        showMessage("Enter valid pickup coordinates.", "error");
        return;
    }
    saveButton.disabled = true;
    saveButton.textContent = "SAVING...";
    try {
        const savePickup = firebase.functions().httpsCallable("saveVendorPickupLocation");
        await savePickup(data);
        showMessage("Pickup location saved. The fields and coordinate ranges were validated; the location has not been physically inspected.", "success");
    } catch (error) {
        console.error("Saving vendor pickup location failed:", error);
        showMessage(error.message || "Unable to save pickup location.", "error");
    } finally {
        saveButton.disabled = false;
        saveButton.textContent = "SAVE PICKUP LOCATION";
    }
});
