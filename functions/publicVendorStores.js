"use strict";
const admin = require("./firebase-admin-compat");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");

const db = admin.firestore();

exports.syncPublicVendorStore = onDocumentWritten("vendors/{vendorId}", async event => {
  const vendorId = event.params.vendorId;
  const after = event.data?.after;
  const publicRef = db.collection("publicStores").doc(vendorId);

  if (!after || !after.exists) {
    await publicRef.delete().catch(error => {
      if (error.code !== 5 && error.code !== "not-found") throw error;
    });
    return null;
  }

  const vendor = after.data() || {};
  const status = String(vendor.status || vendor.applicationStatus || "").toUpperCase();
  const active = ["APPROVED", "ACTIVE"].includes(status);
  if (!active) {
    await publicRef.set({
      vendorId,
      active: false,
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    return null;
  }

  const storeName = String(vendor.storeName || vendor.businessName || vendor.vendorName || "Dreypella Store").trim().slice(0, 120);
  await publicRef.set({
    vendorId,
    storeName,
    businessName: storeName,
    description: String(vendor.description || "").trim().slice(0, 500),
    category: String(vendor.category || vendor.businessType || "Marketplace").trim().slice(0, 80),
    logoUrl: String(vendor.logoUrl || "").trim().slice(0, 2048),
    active: true,
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return null;
});


exports.publishVendorStore = onCall(async request => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please sign in to publish your store link.");

  const [userSnapshot, vendorSnapshot] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("vendors").doc(uid).get()
  ]);
  if (!userSnapshot.exists || String(userSnapshot.data().role || "").toUpperCase() !== "VENDOR") {
    throw new HttpsError("permission-denied", "Only vendor accounts can publish a storefront.");
  }
  if (!vendorSnapshot.exists) throw new HttpsError("not-found", "Your vendor profile was not found.");
  const vendor = vendorSnapshot.data() || {};
  const status = String(vendor.status || vendor.applicationStatus || "").toUpperCase();
  if (!["APPROVED", "ACTIVE"].includes(status)) {
    throw new HttpsError("failed-precondition", "Your store must be approved before its public link can be shared.");
  }

  const storeName = String(vendor.storeName || vendor.businessName || vendor.vendorName || "Dreypella Store").trim().slice(0, 120);
  await db.collection("publicStores").doc(uid).set({
    vendorId: uid,
    storeName,
    businessName: storeName,
    description: String(vendor.description || "").trim().slice(0, 500),
    category: String(vendor.category || vendor.businessType || "Marketplace").trim().slice(0, 80),
    logoUrl: String(vendor.logoUrl || "").trim().slice(0, 2048),
    active: true,
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  return { success: true, storeUrlPath: "vendor-store.html?vendorId=" + encodeURIComponent(uid) };
});
