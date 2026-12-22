"use strict";
const admin = require("./firebase-admin-compat");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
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
