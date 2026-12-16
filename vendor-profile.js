"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const form = document.getElementById("vendorProfileForm");
const message = document.getElementById("profileMessage");
const saveButton = document.getElementById("saveProfile");
let vendorRef = null;

function showMessage(text, isError) {
    message.textContent = text;
    message.className = "message" + (isError ? " error" : "");
    message.style.display = "block";
}

auth.onAuthStateChanged(async user => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    try {
        const profileSnapshot = await db.collection("users").doc(user.uid).get();
        if (!profileSnapshot.exists || profileSnapshot.data().role !== "VENDOR") {
            window.location.replace("customer-dashboard.html");
            return;
        }
        vendorRef = db.collection("vendors").doc(user.uid);
        const snapshot = await vendorRef.get();
        if (!snapshot.exists) {
            throw new Error("Your vendor profile has not been created yet.");
        }
        const vendor = snapshot.data();
        for (const field of ["storeName", "businessName", "category", "businessType", "phone", "email", "address", "description", "logoUrl"]) {
            const input = document.getElementById(field);
            input.value = vendor[field] || (field === "email" ? user.email || "" : "");
        }
    } catch (error) {
        console.error("Vendor profile load error:", error);
        showMessage(error.message || "Unable to load store settings.", true);
        form.querySelectorAll("input,textarea,button").forEach(control => control.disabled = true);
    }
});

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!vendorRef) return;

    const payload = {};
    for (const field of ["storeName", "businessName", "category", "businessType", "phone", "email", "address", "description", "logoUrl"]) {
        payload[field] = document.getElementById(field).value.trim();
    }

    if (!payload.storeName || !payload.category || !payload.phone || !payload.email || !payload.address) {
        showMessage("Complete the required store details before saving.", true);
        return;
    }

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";
    try {
        payload.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
        await vendorRef.update(payload);
        showMessage("Store details saved successfully.", false);
    } catch (error) {
        console.error("Vendor profile save error:", error);
        showMessage(error.message || "Unable to save store details.", true);
    } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save store details";
    }
});
