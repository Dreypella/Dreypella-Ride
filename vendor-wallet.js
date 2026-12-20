"use strict";

const auth = firebase.auth();
const db = firebase.firestore();
const functions = firebase.functions();
let verifiedPayoutAccount = null;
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
        await loadVendorBanks();

        const snapshot = await db.collection("vendorEarnings")
            .where("vendorId", "==", user.uid)
            .get();

        const payoutSnapshot = await db.collection("vendorPayoutRequests").where("vendorId", "==", user.uid).get();
        const payoutByEarning = new Map(payoutSnapshot.docs.map(doc => [doc.data().earningId, doc.data()]));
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
            rows.innerHTML = '<tr><td colspan="6" class="empty">No completed marketplace earnings have been recorded yet.</td></tr>';
        } else {
            rows.innerHTML = records.map(record => {
                const date = record.createdAt && record.createdAt.toDate
                    ? record.createdAt.toDate().toLocaleDateString("en-NG")
                    : "—";
                const status = String(record.settlementStatus || record.status || "PENDING").toUpperCase();
                const settledStatus = status === "PAID" || status === "SETTLED";
                const payout = payoutByEarning.get(record.id);
                const payoutStatus = String(payout?.status || "").toUpperCase();
                const canRequest = !settledStatus && (!payoutStatus || payoutStatus === "DECLINED");
                return '<tr>' +
                    '<td>' + escapeText(record.orderReference || record.orderId || record.id) + '</td>' +
                    '<td>' + date + '</td>' +
                    '<td>' + money(record.vendorGross) + '</td>' +
                    '<td>' + money(record.platformFee) + '</td>' +
                    '<td><span class="status ' + (settledStatus ? "settled" : "") + '">' + escapeText(payoutStatus ? "PAYOUT " + payoutStatus : status.replaceAll("_", " ")) + '</span></td>' +
                    (canRequest ? '<td><button type="button" class="settle-button" data-payout="' + escapeText(record.id) + '">REQUEST PAYOUT</button></td>' : '<td>—</td>') +
                    '</tr>';
            }).join("");
            rows.querySelectorAll("[data-payout]").forEach(button => {
                button.addEventListener("click", () => requestPayout(button.dataset.payout, button));
            });
        }
    } catch (error) {
        console.error("Vendor wallet loading error:", error);
        message.textContent = error.message || "Unable to load vendor earnings.";
        message.style.display = "block";
        rows.innerHTML = '<tr><td colspan="6" class="empty">Earnings could not be loaded.</td></tr>';
    }
});

function escapeText(value) {
    return String(value || "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
}


const bankSelect = document.getElementById("vendorBankCode");
const accountNumberInput = document.getElementById("vendorAccountNumber");
const accountNameInput = document.getElementById("vendorAccountName");
const bankMessage = document.getElementById("vendorBankMessage");

async function loadVendorBanks() {
    try {
        const result = await functions.httpsCallable("getBanks")({});
        const banks = Array.isArray(result.data?.banks) ? result.data.banks : [];
        if (!banks.length) throw new Error("No supported banks were returned.");
        bankSelect.innerHTML = '<option value="">Select bank</option>';
        banks.forEach(bank => {
            const option = document.createElement("option");
            option.value = String(bank.code);
            option.textContent = String(bank.name);
            bankSelect.appendChild(option);
        });
    } catch (error) {
        console.error("Vendor bank list error:", error);
        showBankMessage(error.message || "Unable to load supported banks. Refresh and try again.", true);
    }
}
function showBankMessage(text, isError = false) {
    bankMessage.textContent = text;
    bankMessage.style.color = isError ? "#b42318" : "#087443";
}

function resetVerifiedPayoutAccount() {
    verifiedPayoutAccount = null;
    accountNameInput.value = "";
}
bankSelect.addEventListener("change", resetVerifiedPayoutAccount);
accountNumberInput.addEventListener("input", resetVerifiedPayoutAccount);

document.getElementById("verifyVendorBankButton").addEventListener("click", async () => {
    const bankCode = bankSelect.value;
    const accountNumber = accountNumberInput.value.trim();
    if (!bankCode || !/^\\d{10}$/.test(accountNumber)) {
        showBankMessage("Select a bank and enter a valid 10-digit account number.", true);
        return;
    }
    const button = document.getElementById("verifyVendorBankButton");
    button.disabled = true;
    button.textContent = "VERIFYING...";
    try {
        const result = await functions.httpsCallable("verifyBankAccount")({ bankCode, accountNumber });
        const accountName = String(result.data?.accountName || "").trim();
        if (!accountName) throw new Error("The bank account could not be verified.");
        accountNameInput.value = accountName;
        verifiedPayoutAccount = {
            bankCode,
            bankName: bankSelect.options[bankSelect.selectedIndex].textContent.trim(),
            accountNumber,
            accountName
        };
        showBankMessage("Bank account verified. You can now request payout for an eligible earning.");
    } catch (error) {
        resetVerifiedPayoutAccount();
        showBankMessage(error.message || "Unable to verify bank account.", true);
    } finally {
        button.disabled = false;
        button.textContent = "VERIFY BANK ACCOUNT";
    }
});

async function requestPayout(earningId, button) {
    if (!verifiedPayoutAccount) {
        showBankMessage("Verify your bank account before requesting payout.", true);
        return;
    }
    if (!window.confirm("Submit a payout request for this completed earning? The request will be reviewed before any bank transfer is made.")) return;
    button.disabled = true;
    button.textContent = "SUBMITTING...";
    try {
        const result = await functions.httpsCallable("requestVendorPayout")({
            earningId,
            ...verifiedPayoutAccount
        });
        showBankMessage(result.data?.alreadyRequested
            ? "A payout request already exists for this earning."
            : "Payout request submitted for Admin review.");
        window.location.reload();
    } catch (error) {
        showBankMessage(error.message || "Unable to submit payout request.", true);
        button.disabled = false;
        button.textContent = "REQUEST PAYOUT";
    }
}

document.getElementById("logoutButton").addEventListener("click", async () => {
    await auth.signOut();
    window.location.href = "login.html";
});
