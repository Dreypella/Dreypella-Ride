"use strict";

// Compatibility bridge for the modular Firebase Admin SDK.
const admin = require("firebase-admin");
const { getFirestore, FieldValue, Timestamp, GeoPoint, FieldPath, Filter } = require("firebase-admin/firestore");

function firestore(app) {
    return app ? getFirestore(app) : getFirestore();
}

Object.assign(firestore, { FieldValue, Timestamp, GeoPoint, FieldPath, Filter });
admin.firestore = firestore;

module.exports = admin;
