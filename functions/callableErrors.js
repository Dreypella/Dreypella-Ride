"use strict";

const { HttpsError } = require("firebase-functions/v2/https");

const CALLABLE_CODES = new Set([
    "cancelled",
    "unknown",
    "invalid-argument",
    "deadline-exceeded",
    "not-found",
    "already-exists",
    "permission-denied",
    "resource-exhausted",
    "failed-precondition",
    "aborted",
    "out-of-range",
    "unauthenticated",
    "unavailable",
    "data-loss",
    "internal"
]);

function classifyMessage(message) {
    const value = String(message || "").toLowerCase();

    if (/must be logged in|login required|please sign in|sign in before/.test(value)) {
        return "unauthenticated";
    }
    if (/not allowed|cannot pay|cannot reserve|not assigned|not authorized|admin access|administrator access|access denied|only the assigned|only administrators|only an administrator|only a vendor|another customer/.test(value)) {
        return "permission-denied";
    }
    if (/not found|does not exist|was not found|could not be found/.test(value)) {
        return "not-found";
    }
    if (/already been used|already exists|already used/.test(value)) {
        return "already-exists";
    }
    if (/invalid|is required|required\.|must contain|must provide|please provide|valid .* required|incomplete .* information/.test(value)) {
        return "invalid-argument";
    }
    if (/already|insufficient|no longer|not available|not awaiting|expired|cannot be|does not have enough|not eligible|must be approved|must be active|cannot .* yet|has reached its/.test(value)) {
        return "failed-precondition";
    }
    return "internal";
}

function toCallableError(error, fallbackMessage) {
    if (error instanceof HttpsError) {
        return error;
    }

    const rawCode = String(error && error.code || "")
        .replace(/^functions\//, "")
        .toLowerCase();

    const message = String(error && error.message || "");
    const details = error && error.code === "INSUFFICIENT_WALLET_BALANCE"
        ? {
            code: "INSUFFICIENT_WALLET_BALANCE",
            shortfall: Number.isFinite(Number(error.shortfall)) ? Number(error.shortfall) : null,
            walletBalance: Number.isFinite(Number(error.walletBalance)) ? Number(error.walletBalance) : null,
            requiredAmount: Number.isFinite(Number(error.requiredAmount)) ? Number(error.requiredAmount) : null
        }
        : undefined;

    if (CALLABLE_CODES.has(rawCode)) {
        return new HttpsError(rawCode, message || fallbackMessage, details || error.details);
    }

    const classifiedCode = classifyMessage(message);
    if (classifiedCode === "internal") {
        return new HttpsError("internal", fallbackMessage || "The request could not be completed. Please try again.");
    }

    return new HttpsError(classifiedCode, message || fallbackMessage, details);
}

module.exports = {
    classifyMessage,
    toCallableError
};
