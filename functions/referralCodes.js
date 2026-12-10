"use strict";

const admin = require("firebase-admin");
const db = admin.firestore();

function createReferralCode(uid) {
    return "DRP" + String(uid).slice(0, 12).toUpperCase();
}

async function ensureReferralCode(data, context) {
    const uid = context && context.auth && context.auth.uid;
    if (!uid) throw new Error("You must be logged in to access your referral code.");

    const userRef = db.collection("users").doc(uid);
    const code = createReferralCode(uid);
    const codeRef = db.collection("referralCodes").doc(code);

    return db.runTransaction(async transaction => {
        const [userSnapshot, codeSnapshot] = await Promise.all([
            transaction.get(userRef),
            transaction.get(codeRef)
        ]);

        if (!userSnapshot.exists) throw new Error("User profile was not found.");
        const user = userSnapshot.data();
        const existingCode = String(user.referralCode || "").trim().toUpperCase();

        if (existingCode && existingCode !== code) {
            if (codeSnapshot.exists && codeSnapshot.data().userId !== uid) {
                throw new Error("Your referral code is already registered to another account.");
            }
            if (!codeSnapshot.exists) {
                transaction.create(codeRef, {
                    code: existingCode,
                    userId: uid,
                    createdAt: admin.firestore.FieldValue.serverTimestamp()
                });
            }
            return { success: true, referralCode: existingCode };
        }

        if (codeSnapshot.exists && codeSnapshot.data().userId !== uid) {
            throw new Error("A referral code conflict was detected.");
        }

        const now = admin.firestore.FieldValue.serverTimestamp();
        if (!existingCode) {
            transaction.update(userRef, {
                referralCode: code,
                updatedAt: now
            });
        }

        if (!codeSnapshot.exists) {
            transaction.create(codeRef, {
                code,
                userId: uid,
                createdAt: now
            });
        }

        return { success: true, referralCode: existingCode || code };
    });
}

module.exports = { createReferralCode, ensureReferralCode };
