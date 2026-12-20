"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const functions = firebase.functions();
const rows = document.getElementById("settlementRows");
const message = document.getElementById("settlementMessage");
const payoutRequestRows = document.getElementById("payoutRequestRows");

function money(value) {
    return "₦" + Number(value || 0).toLocaleString("en-NG", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function escapeText(value) {
    return String(value || "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
}

function showMessage(text, isError) {
    message.textContent = text;
    message.className = "message" + (isError ? " error" : "");
    message.style.display = "block";
}

async function loadSettlements() {
    rows.innerHTML = '<tr><td colspan="6" class="empty">Loading records...</td></tr>';
    try {
        const snapshot = await db.collection("vendorEarnings").get();
        const records = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const vendorIds = [...new Set(records.map(record => record.vendorId).filter(Boolean))];
        const vendorNames = {};
        await Promise.all(vendorIds.map(async vendorId => {
            const vendor = await db.collection("vendors").doc(vendorId).get();
            vendorNames[vendorId] = vendor.exists
                ? vendor.data().storeName || vendor.data().businessName || vendorId
                : vendorId;
        }));

        const pending = records.filter(record => String(record.settlementStatus || "").toUpperCase() === "PENDING");
        const settled = records.filter(record => String(record.settlementStatus || "").toUpperCase() === "PAID");
        const pendingTotal = pending.reduce((sum, record) => sum + Number(record.vendorGross || 0), 0);
        const settledTotal = settled.reduce((sum, record) => sum + Number(record.vendorGross || 0), 0);

        document.getElementById("pendingCount").textContent = String(pending.length);
        document.getElementById("pendingAmount").textContent = money(pendingTotal);
        document.getElementById("settledAmount").textContent = money(settledTotal);

        records.sort((a, b) => {
            const aTime = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
            const bTime = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
            return bTime - aTime;
        });

        if (!records.length) {
            rows.innerHTML = '<tr><td colspan="6" class="empty">No completed marketplace earnings have been recorded.</td></tr>';
            return;
        }

        rows.innerHTML = records.map(record => {
            const isPending = String(record.settlementStatus || "").toUpperCase() === "PENDING";
            const status = isPending ? "PENDING" : "PAID";
            return '<tr>' +
                '<td>' + escapeText(record.orderReference || record.orderId || record.id) + '</td>' +
                '<td>' + escapeText(vendorNames[record.vendorId] || record.vendorId) + '</td>' +
                '<td>' + money(record.vendorGross) + '</td>' +
                '<td>' + money(record.platformFee) + '</td>' +
                '<td><span class="status ' + (isPending ? "" : "paid") + '">' + status + '</span></td>' +
                '<td>' + (isPending
                    ? '<button class="settle-button" type="button" data-settle="' + escapeText(record.id) + '">RECORD TRANSFER</button>'
                    : escapeText(record.settlementReference || "Recorded")) +
                '</td></tr>';
        }).join("");

        await loadVendorPayoutRequests();
        rows.querySelectorAll("[data-settle]").forEach(button => {
            button.addEventListener("click", () => recordSettlement(button.dataset.settle, button));
        });
    } catch (error) {
        console.error("Vendor settlement load error:", error);
        showMessage(error.message || "Unable to load vendor earnings.", true);
        rows.innerHTML = '<tr><td colspan="6" class="empty">Unable to load settlement records.</td></tr>';
    }
}


async function loadVendorPayoutRequests() {
    payoutRequestRows.innerHTML = '<tr><td colspan="6" class="empty">Loading payout requests...</td></tr>';
    try {
        const snapshot = await db.collection("vendorPayoutRequests").where("status", "==", "PENDING").get();
        const requests = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        requests.sort((a, b) => {
            const at = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
            const bt = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
            return at - bt;
        });
        if (!requests.length) {
            payoutRequestRows.innerHTML = '<tr><td colspan="6" class="empty">No pending vendor payout requests.</td></tr>';
            return;
        }
        payoutRequestRows.innerHTML = requests.map(request =>
            '<tr>' +
            '<td>' + escapeText(request.vendorName || request.vendorId) + '</td>' +
            '<td>' + escapeText(request.earningId) + '</td>' +
            '<td>' + money(request.amount) + '</td>' +
            '<td>' + escapeText(request.bankName) + '<br>' + escapeText(request.accountNumber) + '<br>' + escapeText(request.accountName) + '</td>' +
            '<td>' + escapeText(request.createdAt && request.createdAt.toDate ? request.createdAt.toDate().toLocaleString("en-NG") : "—") + '</td>' +
            '<td><button class="settle-button" type="button" data-payout-approve="' + escapeText(request.id) + '">RECORD PAID</button> <button type="button" data-payout-decline="' + escapeText(request.id) + '">DECLINE</button></td>' +
            '</tr>'
        ).join("");
        payoutRequestRows.querySelectorAll("[data-payout-approve]").forEach(button =>
            button.addEventListener("click", () => completeVendorPayout(button.dataset.payoutApprove, button))
        );
        payoutRequestRows.querySelectorAll("[data-payout-decline]").forEach(button =>
            button.addEventListener("click", () => declineVendorPayout(button.dataset.payoutDecline, button))
        );
    } catch (error) {
        console.error("Vendor payout request loading error:", error);
        payoutRequestRows.innerHTML = '<tr><td colspan="6" class="empty">Unable to load payout requests.</td></tr>';
        showMessage(error.message || "Unable to load vendor payout requests.", true);
    }
}

async function completeVendorPayout(requestId, button) {
    if (!window.confirm("Have you completed the bank transfer to the vendor account shown? This action records a completed transfer; it does not send money.")) return;
    const reference = window.prompt("Enter the completed bank transfer reference:");
    if (!reference || !reference.trim()) return;
    button.disabled = true;
    button.textContent = "RECORDING...";
    try {
        await functions.httpsCallable("approveVendorPayoutRequest")({
            requestId,
            bankTransferReference: reference.trim()
        });
        showMessage("Vendor payout recorded successfully.", false);
        await loadSettlements();
    } catch (error) {
        showMessage(error.message || "Unable to record vendor payout.", true);
        button.disabled = false;
        button.textContent = "RECORD PAID";
    }
}

async function declineVendorPayout(requestId, button) {
    const note = window.prompt("Reason for declining this payout request:");
    if (note === null) return;
    button.disabled = true;
    try {
        await functions.httpsCallable("declineVendorPayoutRequest")({ requestId, note });
        showMessage("Vendor payout request declined.", false);
        await loadSettlements();
    } catch (error) {
        showMessage(error.message || "Unable to decline payout request.", true);
        button.disabled = false;
    }
}

async function recordSettlement(earningId, button) {
    const confirmed = window.confirm(
        "Have you already completed the external bank transfer for this vendor? This action only records the transfer; it does not send money."
    );
    if (!confirmed) return;

    const reference = window.prompt("Enter the completed bank transfer reference:");
    if (!reference || !reference.trim()) return;

    const record = await db.collection("vendorEarnings").doc(earningId).get();
    if (!record.exists) {
        showMessage("Vendor earning record was not found.", true);
        return;
    }

    button.disabled = true;
    button.textContent = "RECORDING...";
    try {
        const settle = functions.httpsCallable("recordVendorSettlement");
        const result = await settle({
            earningId,
            amount: Number(record.data().vendorGross),
            bankTransferReference: reference.trim()
        });
        if (!result.data || result.data.success !== true) {
            throw new Error("The settlement could not be recorded.");
        }
        showMessage(result.data.alreadyProcessed
            ? "This settlement was already recorded."
            : "Vendor settlement recorded successfully.", false);
        await loadSettlements();
    } catch (error) {
        console.error("Vendor settlement recording error:", error);
        showMessage(error.message || "Unable to record vendor settlement.", true);
        button.disabled = false;
        button.textContent = "RECORD TRANSFER";
    }
}

auth.onAuthStateChanged(async user => {
    if (!user) {
        window.location.href = "login.html";
        return;
    }
    try {
        const userSnapshot = await db.collection("users").doc(user.uid).get();
        const role = userSnapshot.exists ? String(userSnapshot.data().role || "").toUpperCase() : "";
        if (!["ADMIN", "SUPER_ADMIN"].includes(role)) {
            showMessage("Administrator access is required.", true);
            rows.innerHTML = '<tr><td colspan="6" class="empty">Access denied.</td></tr>';
            return;
        }
        await loadSettlements();
    } catch (error) {
        console.error("Admin settlement authorization error:", error);
        showMessage(error.message || "Unable to verify administrator access.", true);
    }
});

document.getElementById("refreshButton").addEventListener("click", loadSettlements);
document.getElementById("refreshPayoutRequests").addEventListener("click", loadVendorPayoutRequests);
document.getElementById("logoutButton").addEventListener("click", async () => {
    await auth.signOut();
    window.location.href = "login.html";
});
