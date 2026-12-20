"use strict";

const admin = require("./firebase-admin-compat");
const { FieldValue } = require("firebase-admin/firestore");
const db = admin.firestore();

function createReferralCode(uid) {
    return "DRP" + String(uid).toUpperCase();
}

async function ensureReferralCode(data, context) {
    const uid = context && context.auth && context.auth.uid;
    if (!uid) throw new Error("You must be logged in to access your referral code.");

    const userRef = db.collection("users").doc(uid);
    const code = createReferralCode(uid);
    const codeRef = db.collection("referralCodes").doc(code);

    return db.runTransaction(async transaction => {
        const userSnapshot = await transaction.get(userRef);
        if (!userSnapshot.exists) throw new Error("User profile was not found.");

        const user = userSnapshot.data();
        const existingCode = String(user.referralCode || "").trim().toUpperCase();
        let legacyReferrer = null;

        // Older registrations stored the inviter's code in referralCode.
        // Resolve that attribution once, then replace the field with this
        // account's own shareable code.
        if (!user.referredBy && existingCode && existingCode !== code) {
            const legacyCodeSnapshot = await transaction.get(
                db.collection("referralCodes").doc(existingCode)
            );
            if (
                legacyCodeSnapshot.exists &&
                legacyCodeSnapshot.data().userId &&
                legacyCodeSnapshot.data().userId !== uid
            ) {
                const legacyReferrerSnapshot = await transaction.get(
                    db.collection("users").doc(legacyCodeSnapshot.data().userId)
                );
                const legacyReferrerProfile = legacyReferrerSnapshot.exists
                    ? legacyReferrerSnapshot.data()
                    : null;

                if (
                    legacyReferrerProfile &&
                    String(legacyReferrerProfile.accountStatus || "").toUpperCase() === "ACTIVE" &&
                    legacyReferrerProfile.suspended !== true &&
                    legacyReferrerProfile.disabled !== true
                ) {
                    legacyReferrer = {
                        userId: legacyCodeSnapshot.data().userId,
                        code: existingCode
                    };
                }
            }
        }

        const legacyReferralRef = legacyReferrer
            ? db.collection("referrals").doc(legacyReferrer.userId + "_" + uid)
            : null;
        const legacyReferralSnapshot = legacyReferralRef
            ? await transaction.get(legacyReferralRef)
            : null;

        const codeSnapshot = await transaction.get(codeRef);
        if (codeSnapshot.exists && codeSnapshot.data().userId !== uid) {
            throw new Error("A referral code conflict was detected.");
        }

        const now = FieldValue.serverTimestamp();
        const userUpdates = { updatedAt: now };

        if (existingCode !== code) userUpdates.referralCode = code;
        if (legacyReferrer) {
            userUpdates.referredBy = legacyReferrer.userId;
            userUpdates.referredByCode = legacyReferrer.code;
        }

        if (Object.keys(userUpdates).length > 1) {
            transaction.update(userRef, userUpdates);
        }

        if (!codeSnapshot.exists) {
            transaction.create(codeRef, {
                code,
                userId: uid,
                createdAt: now
            });
        }

        if (legacyReferralRef && !legacyReferralSnapshot.exists) {
            transaction.create(legacyReferralRef, {
                referredUserId: uid,
                referrerUserId: legacyReferrer.userId,
                referralCode: legacyReferrer.code,
                status: "ACTIVE",
                createdAt: now,
                updatedAt: now
            });
        }

        return {
            success: true,
            referralCode: code,
            referredBy: legacyReferrer ? legacyReferrer.userId : user.referredBy || null
        };
    });
}

module.exports = { createReferralCode, ensureReferralCode };
