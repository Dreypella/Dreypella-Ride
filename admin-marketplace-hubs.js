"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const form = document.getElementById("hubForm");
const hubList = document.getElementById("hubList");
const message = document.getElementById("hubMessage");
const saveButton = document.getElementById("saveHub");

function showHubMessage(text, type) {
    message.textContent = text;
    message.className = "show " + type;
}
function value(id) { return document.getElementById(id).value.trim(); }
function setValue(id, value) { document.getElementById(id).value = value ?? ""; }

function resetHubForm() {
    form.reset();
    setValue("hubId", "");
    setValue("hubCountry", "Nigeria");
    document.getElementById("formTitle").textContent = "Add a hub";
    saveButton.textContent = "SAVE APPROVED HUB";
}

function editHub(hub) {
    setValue("hubId", hub.hubId);
    setValue("hubName", hub.name);
    setValue("hubAddress", hub.addressLine);
    setValue("hubCity", hub.city);
    setValue("hubState", hub.state);
    setValue("hubCountry", hub.country || "Nigeria");
    setValue("hubLatitude", hub.latitude);
    setValue("hubLongitude", hub.longitude);
    setValue("hubMaxWeight", hub.maxWeightKg);
    setValue("hubMaxVolume", hub.maxVolumeCm3);
    setValue("hubContactName", hub.contactName);
    setValue("hubContactPhone", hub.contactPhone);
    document.getElementById("formTitle").textContent = "Edit hub";
    saveButton.textContent = "UPDATE HUB";
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderHubs(snapshot) {
    if (snapshot.empty) {
        hubList.textContent = "No Marketplace hubs have been registered.";
        return;
    }
    hubList.innerHTML = "";
    snapshot.forEach(doc => {
        const hub = doc.data() || {};
        const card = document.createElement("article");
        card.className = "hub";
        const title = document.createElement("h3");
        title.textContent = hub.name || "Marketplace Hub";
        const details = document.createElement("small");
        details.textContent = [hub.addressLine, hub.city, hub.state, hub.country].filter(Boolean).join(", ") +
            " · Capacity " + Number(hub.maxWeightKg || 0) + " kg / " + Number(hub.maxVolumeCm3 || 0) + " cm³" +
            " · " + String(hub.status || "UNKNOWN");
        const actions = document.createElement("div");
        actions.className = "actions";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "secondary";
        edit.textContent = "EDIT";
        edit.addEventListener("click", () => editHub({ ...hub, hubId: doc.id }));
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.textContent = String(hub.status || "").toUpperCase() === "APPROVED" ? "DEACTIVATE" : "REACTIVATE";
        toggle.addEventListener("click", async () => {
            if (!window.confirm("Change the status of " + (hub.name || "this hub") + "?")) return;
            try {
                const save = firebase.functions().httpsCallable("saveMarketplaceHub");
                await save({ ...hub, hubId: doc.id, status: String(hub.status || "").toUpperCase() === "APPROVED" ? "INACTIVE" : "APPROVED" });
                showHubMessage("Hub status updated.", "success");
            } catch (error) {
                showHubMessage(error.message || "Unable to update hub status.", "error");
            }
        });
        actions.append(edit, toggle);
        card.append(title, details, actions);
        hubList.appendChild(card);
    });
}

auth.onAuthStateChanged(async user => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    try {
        const [profile, adminDoc] = await Promise.all([
            db.collection("users").doc(user.uid).get(),
            db.collection("admins").doc(user.uid).get()
        ]);
        const role = String(profile.data()?.role || "").toUpperCase();
        if (role !== "ADMIN" && !adminDoc.exists) {
            window.location.href = "customer-dashboard.html";
            return;
        }
        db.collection("marketplaceHubs").orderBy("createdAt", "desc").onSnapshot(renderHubs, error => {
            console.error("Hub list listener failed:", error);
            hubList.textContent = "Unable to load Marketplace hubs.";
        });
    } catch (error) {
        console.error("Hub admin access check failed:", error);
        showHubMessage("Unable to verify administrator access.", "error");
    }
});

form.addEventListener("submit", async event => {
    event.preventDefault();
    const data = {
        hubId: value("hubId") || null,
        name: value("hubName"),
        addressLine: value("hubAddress"),
        city: value("hubCity"),
        state: value("hubState"),
        country: value("hubCountry"),
        latitude: value("hubLatitude"),
        longitude: value("hubLongitude"),
        maxWeightKg: value("hubMaxWeight"),
        maxVolumeCm3: value("hubMaxVolume"),
        contactName: value("hubContactName"),
        contactPhone: value("hubContactPhone"),
        status: "APPROVED"
    };
    saveButton.disabled = true;
    saveButton.textContent = "SAVING...";
    try {
        const save = firebase.functions().httpsCallable("saveMarketplaceHub");
        await save(data);
        showHubMessage("Marketplace hub saved and approved.", "success");
        resetHubForm();
    } catch (error) {
        console.error("Marketplace hub save failed:", error);
        showHubMessage(error.message || "Unable to save this hub.", "error");
    } finally {
        saveButton.disabled = false;
        if (saveButton.textContent === "SAVING...") saveButton.textContent = "SAVE APPROVED HUB";
    }
});

document.getElementById("resetHub").addEventListener("click", resetHubForm);
