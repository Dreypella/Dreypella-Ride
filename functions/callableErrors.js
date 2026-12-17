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
    "internal",
    "unimplemented"
]);

const GRPC_CODES = {
    "1": "cancelled", "2": "unknown", "3": "invalid-argument",
    "4": "deadline-exceeded", "5": "not-found", "6": "already-exists",
    "7": "permission-denied", "8": "resource-exhausted",
    "9": "failed-precondition", "10": "aborted", "11": "out-of-range",
    "12": "unimplemented", "13": "internal", "14": "unavailable",
    "15": "data-loss", "16": "unauthenticated"
};

function classifyMessage(message) {
    const value = String(message || "").toLowerCase();

    if (/must be logged in|login required|please sign in|sign in before/.test(value)) {
        return "unauthenticated";
    }
    if (/permission.?denied|insufficient permissions|missing or insufficient permissions|does not have permission|not permitted|not allowed|you cannot|cannot pay|cannot reserve|not assigned|not the assigned|not authorized|admin access|administrator access|access denied|account is not currently eligible|driver account is not active|does not match your partner account|location profile does not match your partner role|only the assigned|only administrators|only an administrator|only a vendor|another customer/.test(value)) {
        return "permission-denied";
    }
    if (/routing service|unable to calculate the delivery route|paystack did not return|paystack returned no (?:transaction|payment) data|unable to create the payment checkout/.test(value)) {
        return "unavailable";
    }
    if (/not found|does not exist|was not found|could not be found/.test(value)) {
        return "not-found";
    }
    if (/already been used|already exists|already used|conflict was detected/.test(value)) {
        return "already-exists";
    }
    if (/invalid|is required|required\.|must contain|must be between|must be wallet or paystack|must provide|please provide|please select a valid|minimum .* is|missing .* id|is missing|valid .* required|incomplete .* information/.test(value)) {
        return "invalid-argument";
    }
    if (/already|insufficient|no longer|not available|unavailable|not awaiting|not configured|not been configured|not currently|not yet eligible|not in a .* state|not successful|not confirmed|not active|not supported|not completed|not been completed|could not verify|could not be verified|unexpected currency|expired|cannot be|does not match|mismatch|incorrect|duplicates|duplicate .* seats|outside .* capacity|does not have valid|unable to calculate recipient payment distances|unable to calculate your distance from the pickup location|does not have enough|does not have a valid|not eligible|must be approved|must be active|must be online|must be completed first|remain online|not enough seats|maximum operational distance|before confirming|outside the operational|too old|no valid .* route|only available|only for confirmed|must use secure|has been replaced|payment amount changed|inconsistent|missing its trip|is missing from|has reached its|attempt has failed|has not been completed|has not been confirmed/.test(value)) {
        return "failed-precondition";
    }
    return "internal";
}

function toCallableError(error, fallbackMessage) {
    if (error instanceof HttpsError) {
        return error;
    }

    const rawCodeValue = String(error && error.code || "")
        .replace(/^functions\//, "")
        .toLowerCase();
    const rawCode = GRPC_CODES[rawCodeValue] || rawCodeValue;

    const message = String(error && error.message || "");
    const networkCode = String(
        error && (error.code || error.cause && error.cause.code) || ""
    ).toUpperCase();

    if (
        ["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT",
            "ECONNABORTED", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET", "ABORT_ERR"]
            .includes(networkCode) ||
        (error && error.name === "AbortError") ||
        /fetch failed|network request failed|socket hang up|connect timeout/.test(message.toLowerCase())
    ) {
        return new HttpsError(
            "unavailable",
            fallbackMessage || "A connected service is temporarily unavailable. Please try again."
        );
    }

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
