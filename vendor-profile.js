"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const form = document.getElementById("vendorProfileForm");
const message = document.getElementById("profileMessage");
const saveButton = document.getElementById("saveProfile");
let vendorRef = null;
let currentVendor = null;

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
        currentVendor = vendor;
        await setupVendorStoreShare(user, vendor);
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


async function setupVendorStoreShare(user, vendor) {
    const linkInput = document.getElementById("vendorStorePublicLink");
    const qrHost = document.getElementById("vendorStoreQr");
    const storeLabel = document.getElementById("vendorQrStoreName");
    const message = document.getElementById("vendorStoreShareMessage");
    if (!linkInput || !qrHost || !user || !user.uid) return;
    const say = text => { if (message) message.textContent = text; };

    try {
        const publishStore = firebase.functions().httpsCallable("publishVendorStore");
        await publishStore({});
    } catch (error) {
        console.error("Vendor storefront publishing error:", error);
        say(error.message || "Your public store link could not be activated yet. Please try again later.");
        return;
    }

    const basePath = window.location.href.split("?")[0].replace(/vendor-profile\.html$/i, "");
    const publicUrl = new URL("vendor-store.html", basePath);
    publicUrl.searchParams.set("vendorId", user.uid);
    const storeUrl = publicUrl.toString();
    const name = vendor.storeName || vendor.businessName || vendor.vendorName || "Your Dreypella Store";
    linkInput.value = storeUrl;
    if (storeLabel) storeLabel.textContent = name;

    if (window.QRCode) {
        qrHost.replaceChildren();
        new QRCode(qrHost, { text: storeUrl, width: 220, height: 220, colorDark: "#081B5A", colorLight: "#FFFFFF", correctLevel: QRCode.CorrectLevel.H });
    } else {
        qrHost.textContent = "QR generator unavailable. Your store link is ready to share.";
    }

    const copy = async () => {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(storeUrl);
            else { linkInput.focus(); linkInput.select(); document.execCommand("copy"); }
            say("Store link copied.");
        } catch (error) { say("Copy was blocked by your browser. Select and copy the link above."); }
    };

    document.getElementById("copyVendorStoreLink").onclick = copy;
    document.getElementById("shareVendorStoreLink").onclick = async () => {
        try {
            if (navigator.share) await navigator.share({ title: name + " on Dreypella", text: "Shop " + name + " on Dreypella Marketplace.", url: storeUrl });
            else await copy();
        } catch (error) {
            if (error.name !== "AbortError") say("Unable to open the share menu. Copy the store link instead.");
        }
    };

    document.getElementById("downloadVendorStoreQr").onclick = () => {
        const canvas = qrHost.querySelector("canvas");
        const image = qrHost.querySelector("img");
        const dataUrl = (canvas && canvas.toDataURL("image/png")) || (image && image.src);
        if (!dataUrl) { say("The QR code is not ready yet. Please try again."); return; }
        const anchor = document.createElement("a");
        anchor.href = dataUrl;
        anchor.download = "dreypella-store-qr-" + user.uid.slice(0, 8) + ".png";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        say("QR code download started.");
    };

    document.getElementById("printVendorStoreQr").onclick = () => {
        const canvas = qrHost.querySelector("canvas");
        const image = qrHost.querySelector("img");
        const dataUrl = (canvas && canvas.toDataURL("image/png")) || (image && image.src);
        if (!dataUrl) { say("The QR code is not ready yet. Please try again."); return; }
        const printWindow = window.open("", "_blank", "width=700,height=800");
        if (!printWindow) { say("Allow pop-ups to print your QR flyer."); return; }
        const safeName = escapeHtml(name);
        printWindow.document.write("<!doctype html><html><head><title>" + safeName + " | Dreypella</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:48px;color:#081B5A}h1{font-size:30px;margin:0 0 12px}p{color:#555;font-size:17px}.qr{width:320px;height:320px;margin:24px auto}img{width:100%;height:100%}.brand{font-weight:900;letter-spacing:2px;margin-top:30px}</style></head><body><h1>" + safeName + "</h1><p>Scan to shop this store on Dreypella Marketplace</p><div class='qr'><img src='" + dataUrl + "' alt='Store QR code'></div><p>" + escapeHtml(storeUrl) + "</p><div class='brand'>DREYPELLA RIDE · MOVE. DELIVER. SHOP. EARN.</div><script>window.onload=function(){window.print();};<\\/script></body></html>");
        printWindow.document.close();
        say("Your printable QR flyer is ready.");
    };
}

function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    })[character]);
}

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
        currentVendor = { ...(currentVendor || {}), ...payload };
        document.getElementById("vendorQrStoreName").textContent = currentVendor.storeName || currentVendor.businessName || "Your Dreypella Store";
        showMessage("Store details saved successfully.", false);
    } catch (error) {
        console.error("Vendor profile save error:", error);
        showMessage(error.message || "Unable to save store details.", true);
    } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save store details";
    }
});
