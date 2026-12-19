"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const rows = document.getElementById("earningsRows");
const message = document.getElementById("walletMessage");
const money = value => "₦" + Number(value || 0).toLocaleString("en-NG", {minimumFractionDigits:2,maximumFractionDigits:2});

auth.onAuthStateChanged(async user => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }

    try {
        const profileSnap = await db.collection("users").doc(user.uid).get();
        if (!profileSnap.exists || profileSnap.data().role !== "VENDOR") {
            window.location.replace("customer-dashboard.html");
            return;
        }
        const vendorSnap = await db.collection("vendors").doc(user.uid).get();
        if (!vendorSnap.exists) {
            window.location.replace("vendor-dashboard.html?application=missing");
            return;
        }

        const vendor = vendorSnap.data();
        if (!["APPROVED", "ACTIVE"].includes(String(vendor.status || vendor.applicationStatus || "PENDING").toUpperCase())) {
            window.location.replace("vendor-dashboard.html?application=pending");
            return;
        }
        const name = vendor.storeName || vendor.businessName || user.displayName || "Vendor";
        document.getElementById("sidebarVendorName").textContent = name;
        document.getElementById("vendorAvatar").textContent = name.charAt(0).toUpperCase();

        const snapshot = await db.collection("vendorEarnings")
            .where("vendorId", "==", user.uid)
            .get();

        const records = snapshot.docs.map(doc => ({id: doc.id, ...doc.data()}))
            .sort((a, b) => {
                const aTime = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
                const bTime = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
                return bTime - aTime;
            });

        let pending = 0;
        let settled = 0;
        let total = 0;

        for (const record of records) {
            const amount = Number(record.vendorGross || 0);
            total += amount;
            if (String(record.settlementStatus || "").toUpperCase() === "PAID" ||
                String(record.status || "").toUpperCase() === "SETTLED") {
                settled += amount;
            } else {
                pending += amount;
            }
        }

        document.getElementById("pendingAmount").textContent = money(pending);
        document.getElementById("settledAmount").textContent = money(settled);
        document.getElementById("totalAmount").textContent = money(total);
        document.getElementById("recordCount").textContent = records.length + (records.length === 1 ? " record" : " records");
        document.getElementById("completedRecordCount").textContent = records.length.toLocaleString("en-NG");

        if (!records.length) {
            rows.innerHTML = '<tr><td colspan="5" class="empty">No completed marketplace earnings have been recorded yet.</td></tr>';
        } else {
            rows.innerHTML = records.map(record => {
                const date = record.createdAt && record.createdAt.toDate
                    ? record.createdAt.toDate().toLocaleDateString("en-NG")
                    : "—";
                const status = String(record.settlementStatus || record.status || "PENDING").toUpperCase();
                const settledStatus = status === "PAID" || status === "SETTLED";
                return '<tr>' +
                    '<td>' + escapeText(record.orderReference || record.orderId || record.id) + '</td>' +
                    '<td>' + date + '</td>' +
                    '<td>' + money(record.vendorGross) + '</td>' +
                    '<td>' + money(record.platformFee) + '</td>' +
                    '<td><span class="status ' + (settledStatus ? "settled" : "") + '">' + escapeText(status.replaceAll("_", " ")) + '</span></td>' +
                    '</tr>';
            }).join("");
        }
    } catch (error) {
        console.error("Vendor wallet loading error:", error);
        message.textContent = error.message || "Unable to load vendor earnings.";
        message.style.display = "block";
        rows.innerHTML = '<tr><td colspan="5" class="empty">Earnings could not be loaded.</td></tr>';
    }
});

function escapeText(value) {
    return String(value || "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
}

const walletMenuButton = document.getElementById("walletMenuButton");
const walletSidebar = document.querySelector(".sidebar");
if (walletMenuButton && walletSidebar) {
    walletMenuButton.addEventListener("click", () => {
        const expanded = walletMenuButton.getAttribute("aria-expanded") === "true";
        walletMenuButton.setAttribute("aria-expanded", String(!expanded));
        walletSidebar.classList.toggle("mobile-open", !expanded);
        walletMenuButton.textContent = expanded ? "☰ Menu" : "✕ Close menu";
    });
}

document.getElementById("logoutButton").addEventListener("click", async () => {
    await auth.signOut();
    window.location.href = "login.html";
});
