"use strict";

// Compatibility bridge for the modular Firebase Admin SDK.
const admin = require("firebase-admin");
const { getFirestore, FieldValue, Timestamp, GeoPoint, FieldPath, Filter } = require("firebase-admin/firestore");

function firestore(app) {
    return app ? getFirestore(app) : getFirestore();
}

// The Admin SDK exposes firestore as a getter. Extend the callable namespace
// rather than assigning to the read-only admin.firestore property.
const firestoreNamespace = admin.firestore;
Object.assign(firestoreNamespace, { FieldValue, Timestamp, GeoPoint, FieldPath, Filter });

module.exports = admin;
