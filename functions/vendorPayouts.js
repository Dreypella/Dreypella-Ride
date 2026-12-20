"use strict";

const admin = require("./firebase-admin-compat");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { PAYSTACK_SECRET_KEY } = require("./paystack");
const PAYSTACK_OPTIONS = { secrets: [PAYSTACK_SECRET_KEY] };
const { recordVendorSettlement } = require("./marketplaceOrders");
const { getBanks, verifyBankAccount } = require("./bankFunctions");

const db = admin.firestore();

function requireUid(request) {
    if (!request.auth || !request.auth.uid) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    return request.auth.uid;
}

async function requireAdmin(uid) {
    const snapshot = await db.collection("users").doc(uid).get();
    const role = snapshot.exists ? String(snapshot.data().role || "").toUpperCase() : "";
    if (!["ADMIN", "SUPER_ADMIN"].includes(role)) {
        throw new HttpsError("permission-denied", "Administrator access is required.");
    }
}

exports.requestVendorPayout = onCall(PAYSTACK_OPTIONS, async request => {
    const uid = requireUid(request);
    const data = request.data || {};
    const earningId = String(data.earningId || "").trim();
    const bankCode = String(data.bankCode || "").trim();
    const bankName = String(data.bankName || "").trim();
    const accountNumber = String(data.accountNumber || "").trim();
    const accountName = String(data.accountName || "").trim();

    if (!earningId || earningId.includes("/") || !bankCode || !bankName ||
        !/^\\d{10}$/.test(accountNumber) || !accountName) {
        throw new HttpsError("invalid-argument", "Select a bank and provide a verified 10-digit account before requesting payout.");
    }

    let verifiedAccount;
    try {
        verifiedAccount = await verifyBankAccount(bankCode, accountNumber);
    } catch (error) {
        throw new HttpsError("failed-precondition", error.message || "The payout bank account could not be verified.");
    }
    const banks = await getBanks();
    const bankRecord = banks.find(bank => String(bank.code || "") === bankCode && bank.active !== false);
    if (!bankRecord) {
        throw new HttpsError("invalid-argument", "The selected bank is not supported.");
    }
    const verifiedBankName = String(bankRecord.name || "").trim();
    const verifiedName = String(verifiedAccount.accountName || "").trim();
    if (!verifiedName || verifiedName.toLowerCase() !== accountName.toLowerCase()) {
        throw new HttpsError("failed-precondition", "The payout account name does not match the bank verification result.");
    }

    const userRef = db.collection("users").doc(uid);
    const vendorRef = db.collection("vendors").doc(uid);
    const earningRef = db.collection("vendorEarnings").doc(earningId);
    const requestRef = db.collection("vendorPayoutRequests").doc(earningId);

    return db.runTransaction(async transaction => {
        const [userSnapshot, vendorSnapshot, earningSnapshot, payoutSnapshot] = await Promise.all([
            transaction.get(userRef),
            transaction.get(vendorRef),
            transaction.get(earningRef),
            transaction.get(requestRef)
        ]);
        const role = userSnapshot.exists ? String(userSnapshot.data().role || "").toUpperCase() : "";
        if (role !== "VENDOR") throw new HttpsError("permission-denied", "Only vendor accounts can request vendor payouts.");
        if (!vendorSnapshot.exists || !["APPROVED", "ACTIVE"].includes(String(vendorSnapshot.data().status || vendorSnapshot.data().applicationStatus || "").toUpperCase())) {
            throw new HttpsError("failed-precondition", "Your vendor account must be approved before requesting a payout.");
        }
        if (!earningSnapshot.exists || earningSnapshot.data().vendorId !== uid) {
            throw new HttpsError("not-found", "This earning does not belong to your vendor account.");
        }
        const earning = earningSnapshot.data();
        const amount = Math.round(Number(earning.vendorGross) * 100) / 100;
        if (!Number.isFinite(amount) || amount <= 0 ||
            String(earning.settlementStatus || "").toUpperCase() !== "PENDING" ||
            String(earning.status || "").toUpperCase() !== "PENDING_SETTLEMENT") {
            throw new HttpsError("failed-precondition", "This earning is not currently eligible for payout.");
        }
        const now = admin.firestore.FieldValue.serverTimestamp();
        const requestData = {
            requestId: requestRef.id,
            earningId,
            vendorId: uid,
            vendorName: String(vendorSnapshot.data().storeName || vendorSnapshot.data().businessName || userSnapshot.data().name || "Vendor"),
            amount,
            currency: earning.currency || "NGN",
            bankCode,
            bankName: verifiedBankName,
            accountNumber,
            accountName: verifiedName,
            status: "PENDING",
            updatedAt: now
        };
        if (payoutSnapshot.exists) {
            const prior = payoutSnapshot.data();
            if (prior.vendorId !== uid) {
                throw new HttpsError("permission-denied", "This payout request belongs to another vendor.");
            }
            if (prior.status === "PENDING") {
                return { success: true, alreadyRequested: true, requestId: requestRef.id, amount };
            }
            if (prior.status !== "DECLINED") {
                throw new HttpsError("failed-precondition", "This earning already has a completed payout request.");
            }
            requestData.createdAt = prior.createdAt || now;
            requestData.resubmittedAt = now;
            transaction.update(requestRef, requestData);
        } else {
            requestData.createdAt = now;
            transaction.create(requestRef, requestData);
        }
        return { success: true, alreadyRequested: false, requestId: requestRef.id, amount };
    });
});

exports.approveVendorPayoutRequest = onCall(async request => {
    const uid = requireUid(request);
    await requireAdmin(uid);
    const data = request.data || {};
    const requestId = String(data.requestId || "").trim();
    const bankTransferReference = String(data.bankTransferReference || "").trim();
    if (!requestId || requestId.includes("/") || !bankTransferReference || bankTransferReference.length > 120) {
        throw new HttpsError("invalid-argument", "A payout request ID and completed bank transfer reference are required.");
    }
    const payoutRef = db.collection("vendorPayoutRequests").doc(requestId);
    const payout = await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(payoutRef);
        if (!snapshot.exists) throw new HttpsError("not-found", "Vendor payout request was not found.");
        const current = snapshot.data();
        if (current.status === "COMPLETED") {
            if (current.bankTransferReference === bankTransferReference) return { ...current, alreadyProcessed: true };
            throw new HttpsError("already-exists", "This payout request has already been paid with a different transfer reference.");
        }
        if (current.status !== "PENDING") throw new HttpsError("failed-precondition", "This payout request is not available for approval.");
        transaction.update(payoutRef, {
            status: "PROCESSING",
            processingBy: uid,
            processingAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        return { ...current, alreadyProcessed: false };
    });
    if (payout.alreadyProcessed) return { success: true, alreadyProcessed: true, requestId };

    let settlement;
    try {
        settlement = await recordVendorSettlement({
            earningId: payout.earningId,
            amount: payout.amount,
            bankTransferReference
        }, { auth: request.auth });
    } catch (error) {
        await db.runTransaction(async transaction => {
            const latest = await transaction.get(payoutRef);
            if (latest.exists && latest.data().status === "PROCESSING" && latest.data().processingBy === uid) {
                transaction.update(payoutRef, {
                    status: "PENDING",
                    processingBy: admin.firestore.FieldValue.delete(),
                    processingAt: admin.firestore.FieldValue.delete(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp()
                });
            }
        });
        throw error;
    }

    await payoutRef.update({
        status: "COMPLETED",
        bankTransferReference,
        settledBy: uid,
        settledAt: admin.firestore.FieldValue.serverTimestamp(),
        processingBy: admin.firestore.FieldValue.delete(),
        processingAt: admin.firestore.FieldValue.delete(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    const auditRef = db.collection("adminAuditLogs").doc();
    const notificationRef = db.collection("notifications").doc();
    const auditAndNotice = db.batch();
    auditAndNotice.create(auditRef, {
        action: "VENDOR_PAYOUT_APPROVED",
        adminId: uid,
        payoutRequestId: requestId,
        vendorId: payout.vendorId,
        earningId: payout.earningId,
        amount: payout.amount,
        bankTransferReference,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    auditAndNotice.create(notificationRef, {
        userId: payout.vendorId,
        type: "VENDOR_PAYOUT_COMPLETED",
        title: "Vendor payout completed",
        message: "Your vendor payout of NGN " + Number(payout.amount).toFixed(2) + " has been recorded as paid.",
        read: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    try {
        await auditAndNotice.commit();
    } catch (error) {
        console.error("Vendor payout audit/notification write failed:", error);
    }
    return { success: true, alreadyProcessed: Boolean(settlement.alreadyProcessed), requestId };
});

exports.declineVendorPayoutRequest = onCall(async request => {
    const uid = requireUid(request);
    await requireAdmin(uid);
    const data = request.data || {};
    const requestId = String(data.requestId || "").trim();
    const note = String(data.note || "").trim().slice(0, 500);
    if (!requestId || requestId.includes("/")) throw new HttpsError("invalid-argument", "A valid payout request ID is required.");
    const payoutRef = db.collection("vendorPayoutRequests").doc(requestId);
    const result = await db.runTransaction(async transaction => {
        const snapshot = await transaction.get(payoutRef);
        if (!snapshot.exists) throw new HttpsError("not-found", "Vendor payout request was not found.");
        if (snapshot.data().status !== "PENDING") throw new HttpsError("failed-precondition", "Only pending payout requests can be declined.");
        transaction.update(payoutRef, {
            status: "DECLINED",
            adminNote: note,
            declinedBy: uid,
            declinedAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        const auditRef = db.collection("adminAuditLogs").doc();
        const notificationRef = db.collection("notifications").doc();
        transaction.create(auditRef, {
            action: "VENDOR_PAYOUT_DECLINED",
            adminId: uid,
            payoutRequestId: requestId,
            vendorId: snapshot.data().vendorId,
            earningId: snapshot.data().earningId,
            amount: snapshot.data().amount,
            note,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
        transaction.create(notificationRef, {
            userId: snapshot.data().vendorId,
            type: "VENDOR_PAYOUT_DECLINED",
            title: "Vendor payout request declined",
            message: note || "Your vendor payout request was declined. Please contact Dreypella support if you need clarification.",
            read: false,
            createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
        return { success: true };
    });
    return result;
});
