"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const form = document.getElementById("vendorApplicationForm");
const submitButton = document.getElementById("submitApplication");
const message = document.getElementById("applicationMessage");

function showMessage(text, type) {
    message.textContent = text;
    message.className = "show " + type;
}

function setValue(id, value) {
    document.getElementById(id).value = value || "";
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
        if (String(profile.role || "").toUpperCase() !== "VENDOR" || profile.partnerAgreementAccepted !== true || String(profile.agreementRole || "").toUpperCase() !== "VENDOR") {
            form.querySelectorAll("input,select,textarea,button").forEach(control => control.disabled = true);
            showMessage("This application is available only to registered Vendor accounts that have accepted the Vendor partner agreement.", "error");
            return;
        }
        if (vendorSnapshot.exists) {
            const vendor = vendorSnapshot.data() || {};
            const status = String(vendor.status || "").toUpperCase();
            if (status === "APPROVED") {
                showMessage("Your vendor account is already approved. Continue to your vendor dashboard.", "success");
                form.querySelectorAll("input,select,textarea,button").forEach(control => control.disabled = true);
                return;
            }
            if (status === "SUSPENDED") {
                showMessage("Your vendor account is suspended. Contact Dreypella support before proceeding.", "error");
                form.querySelectorAll("input,select,textarea,button").forEach(control => control.disabled = true);
                return;
            }
            if (status === "PENDING") {
                showMessage("Your application is already pending administrator review. You can update the information and resubmit it below.", "success");
            }
            setValue("businessName", vendor.businessName || vendor.storeName);
            setValue("category", vendor.category);
            setValue("phone", vendor.phone || profile.phone);
            setValue("email", vendor.email || profile.email || user.email);
            setValue("addressLine", vendor.businessAddress?.addressLine);
            setValue("city", vendor.businessAddress?.city);
            setValue("state", vendor.businessAddress?.state);
            setValue("country", vendor.businessAddress?.country || "Nigeria");
            setValue("description", vendor.description);
        } else {
            setValue("phone", profile.phone);
            setValue("email", profile.email || user.email);
        }
    } catch (error) {
        console.error("Vendor application startup failed:", error);
        showMessage(error.message || "Unable to load the vendor application.", "error");
    }
});

form.addEventListener("submit", async event => {
    event.preventDefault();
    const user = auth.currentUser;
    if (!user) {
        showMessage("Please sign in again.", "error");
        return;
    }
    const data = {
        businessName: document.getElementById("businessName").value.trim(),
        category: document.getElementById("category").value,
        phone: document.getElementById("phone").value.trim(),
        email: document.getElementById("email").value.trim(),
        country: document.getElementById("country").value.trim(),
        addressLine: document.getElementById("addressLine").value.trim(),
        city: document.getElementById("city").value.trim(),
        state: document.getElementById("state").value.trim(),
        description: document.getElementById("description").value.trim()
    };
    if (Object.values(data).some(value => !value)) {
        showMessage("Complete every field before submitting your application.", "error");
        return;
    }
    submitButton.disabled = true;
    submitButton.textContent = "SUBMITTING...";
    try {
        const submit = firebase.functions().httpsCallable("submitMarketplaceVendorApplication");
        await submit(data);
        showMessage("Your vendor application has been submitted. Dreypella will review it and update your account status.", "success");
        submitButton.textContent = "APPLICATION SUBMITTED";
    } catch (error) {
        console.error("Vendor application submission failed:", error);
        showMessage(error.message || "Unable to submit your vendor application.", "error");
        submitButton.disabled = false;
        submitButton.textContent = "SUBMIT VENDOR APPLICATION";
    }
});
