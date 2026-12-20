const { defineSecret } = require("firebase-functions/params");
const PAYSTACK_SECRET_KEY = defineSecret("PAYSTACK_SECRET_KEY");

const PAYSTACK_BASE_URL =
    "https://api.paystack.co";

async function paystackRequest(
    endpoint,
    options = {}
) {
    let secretKey = process.env.PAYSTACK_SECRET_KEY || "";
    try {
        secretKey = PAYSTACK_SECRET_KEY.value() || secretKey;
    } catch (_) {
        // Local tests and emulators may use an injected environment variable.
    }

    if (!secretKey) {
        throw new Error(
            "Paystack secret key is not configured."
        );
    }

    const response =
        await fetch(
            `${PAYSTACK_BASE_URL}${endpoint}`,
            {
                method:
                    options.method || "GET",

                headers: {
                    Authorization:
                        `Bearer ${secretKey}`,

                    "Content-Type":
                        "application/json"
                },

                body:
                    options.body
                        ? JSON.stringify(
                            endpoint === "/transaction/initialize"
                                ? {
                                    ...options.body,
                                    channels: Array.isArray(options.body.channels)
                                        ? options.body.channels
                                        : ["card", "bank_transfer", "bank", "ussd"]
                                }
                                : options.body
                        )
                        : undefined
            }
        );

    let result;

    try {
        result =
            await response.json();
    }
    catch(error) {
        throw new Error(
            "Invalid response from Paystack."
        );
    }

    if (
        !response.ok ||
        !result.status
    ) {
        throw new Error(
            result.message ||
            "Paystack request failed."
        );
    }

    return result;
}

module.exports = {
    paystackRequest,
    PAYSTACK_SECRET_KEY
};
