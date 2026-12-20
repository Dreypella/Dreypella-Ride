"use strict";

const crypto = require("crypto");
const admin = require("./firebase-admin-compat");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");

const db = admin.firestore();

function requireUid(request) {
    if (!request.auth || !request.auth.uid) {
        throw new HttpsError("unauthenticated", "Please sign in first.");
    }
    return request.auth.uid;
}

function tokenDocumentId(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

exports.registerPushToken = onCall(async request => {
    const uid = requireUid(request);
    const token = String(request.data?.token || "").trim();
    if (token.length < 50 || token.length > 4096) {
        throw new HttpsError("invalid-argument", "The push token is invalid.");
    }
    const ref = db.collection("pushTokens").doc(tokenDocumentId(token));
    await ref.set({
        userId: uid,
        token,
        platform: String(request.data?.platform || "web").slice(0, 20),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    return { success: true };
});

exports.removePushToken = onCall(async request => {
    const uid = requireUid(request);
    const token = String(request.data?.token || "").trim();
    if (!token) throw new HttpsError("invalid-argument", "A push token is required.");
    const ref = db.collection("pushTokens").doc(tokenDocumentId(token));
    const snapshot = await ref.get();
    if (snapshot.exists && snapshot.data().userId === uid) {
        await ref.delete();
    }
    return { success: true };
});

exports.sendPushForNotification = onDocumentCreated("notifications/{notificationId}", async event => {
    const notification = event.data?.data();
    if (!notification || !notification.userId) return null;

    const snapshot = await db.collection("pushTokens")
        .where("userId", "==", String(notification.userId))
        .limit(500)
        .get();
    if (snapshot.empty) return null;

    const title = String(notification.title || notification.type || "Dreypella Ride").slice(0, 120);
    const body = String(notification.message || notification.body || "You have a new update.").slice(0, 500);
    const data = {
        notificationId: String(event.params.notificationId),
        type: String(notification.type || "GENERAL").slice(0, 80),
        url: String(notification.url || "./notifications.html").slice(0, 500),
        title,
        body
    };
    const docs = snapshot.docs;
    for (let start = 0; start < docs.length; start += 500) {
        const batch = docs.slice(start, start + 500);
        const tokens = batch.map(doc => String(doc.data().token || "")).filter(Boolean);
        if (!tokens.length) continue;
        const response = await admin.messaging().sendEachForMulticast({
            tokens,
            notification: { title, body },
            data,
            webpush: {
                fcmOptions: { link: data.url }
            }
        });
        const deletions = [];
        response.responses.forEach((result, index) => {
            if (!result.success && [
                "messaging/invalid-registration-token",
                "messaging/registration-token-not-registered"
            ].includes(result.error?.code)) {
                deletions.push(batch[index].ref.delete());
            }
        });
        await Promise.all(deletions);
    }
    return null;
});
