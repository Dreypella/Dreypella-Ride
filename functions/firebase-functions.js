const admin =
    require("./firebase-admin-compat");

const { toCallableError } = require("./callableErrors");


const {
    onCall,
    HttpsError
} =
    require("firebase-functions/v2/https");

const { PAYSTACK_SECRET_KEY } = require("./paystack");
const PAYSTACK_OPTIONS = { secrets: [PAYSTACK_SECRET_KEY] };





const {
    payWithWallet
} =
    require(
        "./walletPayments"
    );


const {
    requestWalletWithdrawal
} =
    require(
        "./walletWithdrawals"
    );

const {
    getCustomerTransactions
} =
    require(
        "./customerWallet"
    );

const {
    approveWithdrawal,
    declineWithdrawal
} =
    require(
        "./adminWithdrawals"
    );



/*
    =========================================
    PAY WITH WALLET
    =========================================
*/

exports.payWithWallet =
    onCall(
        async request => {

            try {

                return await payWithWallet(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "payWithWallet error:",
                    error
                );


                throw toCallableError(error, "Wallet payment failed.");

            }

        }
    );



/*
    =========================================
    GET CUSTOMER TRANSACTIONS
    =========================================
*/
exports.getCustomerTransactions = onCall(
    async request => {
        try {
            return await getCustomerTransactions(
                request.data || {},
                {
                    auth: request.auth
                }
            );
        }
        catch(error) {
            console.error(
                "Customer transactions error:",
                error
            );

            throw toCallableError(error, "Unable to load transactions.");
        }
    }
);

/*
    =========================================
    REQUEST WITHDRAWAL
    =========================================
*/

exports.requestWalletWithdrawal =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {

                return await requestWalletWithdrawal(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Withdrawal error:",
                    error
                );


                throw toCallableError(error, "Withdrawal request failed.");

            }

        }
    );

/*
    =========================================
    VERIFY BANK ACCOUNT
    =========================================
*/

const {
    getBanks: listPaystackBanks,
    verifyBankAccount: resolveBankAccount
} = require("./bankFunctions");

exports.getBanks = onCall(PAYSTACK_OPTIONS, async request => {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "You must be logged in.");
    }
    try {
        const banks = await listPaystackBanks();
        return {
            success: true,
            banks: banks
                .filter(bank => bank && bank.code && bank.name && bank.active !== false)
                .map(bank => ({ code: String(bank.code), name: String(bank.name) }))
                .sort((a, b) => a.name.localeCompare(b.name))
        };
    } catch (error) {
        console.error("Bank list loading error:", error);
        throw toCallableError(error, "Unable to load supported banks.");
    }
});

exports.verifyBankAccount =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            if (!request.auth) {

                throw new HttpsError(
                    "unauthenticated",
                    "You must be logged in."
                );

            }

            const bankCode =
                String(
                    request.data?.bankCode || ""
                ).trim();

            const accountNumber =
                String(
                    request.data?.accountNumber || ""
                ).trim();

            if (!bankCode) {

                throw new HttpsError(
                    "invalid-argument",
                    "Bank code is required."
                );

            }

            if (
                !/^\d{10}$/.test(
                    accountNumber
                )
            ) {

                throw new HttpsError(
                    "invalid-argument",
                    "Account number must contain 10 digits."
                );

            }

            try {

                const result =
                    await resolveBankAccount(
                        bankCode,
                        accountNumber
                    );

                return {
                    success: true,
                    accountName:
                        result.accountName
                };

            }
            catch(error) {

                console.error(
                    "Bank account verification error:",
                    error
                );

                throw toCallableError(error, "Unable to verify bank account.");

            }

        }
    );

/*
    =========================================
    WALLET FUNDING
    PAYSTACK
    =========================================
*/

const {
    initializeWalletFunding,
    verifyWalletFunding
} = require("./walletFunding");

/*
    =========================================
    RIDE PAYMENTS
    PAYSTACK
    =========================================
*/

const {
    initializeRidePayment,
    verifyRidePayment
} = require("./ridePayments");

const {
    reserveRideForPayOnDeparture,
    cancelRideBooking
} = require("./rideReservations");

const rideTracking = require("./rideTracking");
const referralCodes = require("./referralCodes");

exports.initializeRidePayment =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {
                return await initializeRidePayment(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {
                console.error(
                    "Ride payment initialization error:",
                    error
                );

                throw toCallableError(error, "Unable to initialize ride payment.");
            }
        }
    );


exports.verifyRidePayment =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {
                return await verifyRidePayment(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {
                console.error(
                    "Ride payment verification error:",
                    error
                );

                throw toCallableError(error, "Unable to verify ride payment.");
            }
        }
    );


exports.cancelRideBooking = onCall(async request => {
    try {
        return await cancelRideBooking(request.data || {}, { auth: request.auth });
    } catch (error) {
        console.error("Ride booking cancellation error:", error);
        throw toCallableError(error, "Unable to cancel ride booking.");
    }
});

exports.updateRideDriverLocation = onCall(async request => {
    try {
        return await rideTracking.updateRideDriverLocation(request.data || {}, { auth: request.auth });
    } catch (error) {
        console.error("Ride driver location update error:", error);
        throw toCallableError(error, "Unable to update ride driver location.");
    }
});

exports.stopRideDriverTracking = onCall(async request => {
    try {
        return await rideTracking.stopRideDriverTracking(request.data || {}, { auth: request.auth });
    } catch (error) {
        console.error("Ride driver tracking stop error:", error);
        throw toCallableError(error, "Unable to stop ride driver tracking.");
    }
});

exports.getRideDriverLocation = onCall(async request => {
    try {
        return await rideTracking.getRideDriverLocation(request.data || {}, { auth: request.auth });
    } catch (error) {
        console.error("Ride driver location lookup error:", error);
        throw toCallableError(error, "Unable to load ride driver location.");
    }
});

exports.updateRideCustomerLocation = onCall(async request => {
    try {
        return await rideTracking.updateRideCustomerLocation(request.data || {}, { auth: request.auth });
    } catch (error) {
        console.error("Ride customer location update error:", error);
        throw toCallableError(error, "Unable to update customer ride location.");
    }
});

exports.stopRideCustomerTracking = onCall(async request => {
    try {
        return await rideTracking.stopRideCustomerTracking(request.data || {}, { auth: request.auth });
    } catch (error) {
        console.error("Ride customer tracking stop error:", error);
        throw toCallableError(error, "Unable to stop customer ride tracking.");
    }
});

exports.getRideCustomerLocationsForDriver = onCall(async request => {
    try {
        return await rideTracking.getRideCustomerLocationsForDriver(request.data || {}, { auth: request.auth });
    } catch (error) {
        console.error("Ride customer location lookup error:", error);
        throw toCallableError(error, "Unable to load passenger locations.");
    }
});

exports.reserveRideForPayOnDeparture =
    onCall(
        async request => {

            try {
                return await reserveRideForPayOnDeparture(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {
                console.error(
                    "Ride pay on departure reservation error:",
                    error
                );

                throw toCallableError(error, "Unable to reserve ride for pay on departure.");
            }
        }
    );


exports.initializeWalletFunding =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {

                return await initializeWalletFunding(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Wallet funding initialization error:",
                    error
                );

                throw toCallableError(error, "Unable to initialize wallet funding.");

            }

        }
    );


exports.verifyWalletFunding =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {

                return await verifyWalletFunding(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Wallet funding verification error:",
                    error
                );

                throw toCallableError(error, "Unable to verify wallet funding.");

            }

        }
    );


/*
    =========================================
    DELIVERY PAYMENTS
    PAYSTACK
    SENDER PAYS
    =========================================
*/

const {
    initializeDeliveryPayment,
    verifyDeliveryPayment
} =
    require("./deliveryPayments");


exports.initializeDeliveryPayment =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {

                return await initializeDeliveryPayment(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Delivery payment initialization error:",
                    error
                );

                throw toCallableError(error, "Unable to initialize delivery payment.");

            }

        }
    );


exports.verifyDeliveryPayment =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {

                return await verifyDeliveryPayment(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Delivery payment verification error:",
                    error
                );

                throw toCallableError(error, "Unable to verify delivery payment.");

            }

        }
    );

/*
    =========================================
    RECEIVER PAYMENT REQUESTS
    PUBLIC RECEIVER PAYMENT FLOW
    =========================================
*/

const {
    createReceiverPaymentRequest,
    getReceiverPaymentRequest,
    initializeReceiverPayment,
    verifyReceiverPayment
} =
    require("./receiverPayments");


/*
    AUTHENTICATED SENDER
    CREATES SECURE RECEIVER PAYMENT LINK
*/

exports.createReceiverPaymentRequest =
    onCall(
        async request => {

            try {

                return await createReceiverPaymentRequest(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Receiver payment request creation error:",
                    error
                );

                throw toCallableError(error, "Unable to create receiver payment request.");

            }

        }
    );


/*
    PUBLIC RECEIVER ACCESS

    Authentication is NOT required.

    The secure payment token is the credential.
*/

exports.getReceiverPaymentRequest =
    onCall(
        async request => {

            try {

                return await getReceiverPaymentRequest(
                    request.data || {}
                );

            }
            catch(error) {

                console.error(
                    "Receiver payment request lookup error:",
                    error
                );

                throw toCallableError(error, "Unable to load receiver payment request.");

            }

        }
    );


exports.initializeReceiverPayment =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {

                return await initializeReceiverPayment(
                    request.data || {}
                );

            }
            catch(error) {

                console.error(
                    "Receiver payment initialization error:",
                    error
                );

                throw toCallableError(error, "Unable to initialize receiver payment.");

            }

        }
    );


exports.verifyReceiverPayment =
    onCall(PAYSTACK_OPTIONS,
        async request => {

            try {

                return await verifyReceiverPayment(
                    request.data || {}
                );

            }
            catch(error) {

                console.error(
                    "Receiver payment verification error:",
                    error
                );

                throw toCallableError(error, "Unable to verify receiver payment.");

            }

        }
    );



/*
    =========================================
    DELIVERY ASSIGNMENT
    PARTNER ACCEPTS DELIVERY
    =========================================
*/

const {
    createRideBooking
} = require("./rideBooking");

const {
    createCustomRideRequest
} = require("./rideRequests");

const {
    findConsolidationCandidates,
    respondToRideConsolidation,
    proposeRideConsolidation
} = require("./rideConsolidation");


const {
    createDelivery,
    calculateDeliveryQuote
} = require("./deliveryCreation");

const {
    acceptDelivery
} = require("./deliveryAssignment");


exports.createRideBooking =
    onCall(
        async request => {
            try {
                return await createRideBooking(
                    request.data || {},
                    {
                        auth: request.auth
                    }
                );
            }
            catch(error) {
                console.error("Ride booking callable failed", {
                    uid: request.auth && request.auth.uid || null,
                    tripId: request.data && request.data.tripId || null,
                    groupId: request.data && request.data.groupId || null,
                    checkoutRequestId: request.data && request.data.checkoutRequestId || null,
                    errorCode: error && error.code || null,
                    errorName: error && error.name || null,
                    errorMessage: error && error.message || "Unknown ride booking error"
                }, error);

                throw toCallableError(error, "Unable to create ride booking.");
            }
        }
    );

exports.createCustomRideRequest =
    onCall(
        async request => {

            try {

                return await createCustomRideRequest(
                    request.data || {},
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error("Custom ride request callable failed", {
                    uid: request.auth && request.auth.uid || null,
                    fromCity: request.data && request.data.fromCity || null,
                    toCity: request.data && request.data.toCity || null,
                    seats: request.data && request.data.seats || null,
                    errorCode: error && error.code || null,
                    errorName: error && error.name || null,
                    errorMessage: error && error.message || "Unknown custom ride request error"
                }, error);

                throw toCallableError(error, "Unable to submit ride request.");

            }

        }
    );


exports.findConsolidationCandidates =
    onCall(
        async request => {

            try {

                return await findConsolidationCandidates(
                    request.data || {},
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Ride consolidation candidate error:",
                    error
                );

                throw toCallableError(error, "Unable to find consolidation candidates.");

            }

        }
    );


exports.proposeRideConsolidation =
    onCall(
        async request => {

            try {

                return await proposeRideConsolidation(
                    request.data || {},
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Ride consolidation proposal error:",
                    error
                );

                throw toCallableError(error, "Unable to propose ride consolidation.");

            }

        }
    );


exports.respondToRideConsolidation =
    onCall(
        async request => {

            try {

                return await respondToRideConsolidation(
                    request.data || {},
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Ride consolidation response error:",
                    error
                );

                throw toCallableError(error, "Unable to respond to ride consolidation.");

            }

        }
    );



exports.calculateDeliveryQuote =
    onCall(
        async request => {
            try {
                return await calculateDeliveryQuote(
                    request.data || {},
                    {
                        auth: request.auth
                    }
                );
            }
            catch(error) {
                console.error(
                    "Delivery quote error:",
                    error
                );

                throw toCallableError(error, "Unable to calculate delivery quote.");
            }
        }
    );

exports.createDelivery =
    onCall(
        async request => {
            try {
                return await createDelivery(
                    request.data || {},
                    {
                        auth: request.auth
                    }
                );
            }
            catch(error) {
                console.error(
                    "Delivery creation error:",
                    error
                );

                throw toCallableError(error, "Unable to create delivery.");
            }
        }
    );

exports.acceptDelivery =
    onCall(
        async request => {

            try {

                return await acceptDelivery(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Delivery acceptance error:",
                    error
                );

                throw toCallableError(error, "Unable to accept delivery.");

            }

        }
    );



/*
    =========================================
    AVAILABLE DELIVERIES
    PARTNER MATCHING
    =========================================
*/

/*
    =========================================
    DELIVERY COMPLETION
    PARTNER COMPLETES DELIVERY
    =========================================
*/

const {
    verifyDeliveryPickup
} = require("./deliveryCompletion");

exports.verifyDeliveryPickup = onCall(async request => {
    try {
        return await verifyDeliveryPickup(request.data || {}, {
            auth: request.auth
        });
    } catch (error) {
        console.error("Pickup verification error:", error);
        throw toCallableError(error, "Unable to verify delivery pickup.");
    }
});

const {
    completeDelivery
} = require("./deliveryCompletion");

exports.completeDelivery =
    onCall(
        async request => {

            try {

                return await completeDelivery(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Delivery completion error:",
                    error
                );

                throw toCallableError(error, "Unable to complete delivery.");

            }

        }
    );

const {
    getAvailableDeliveries
} = require("./deliveryAssignment");


exports.getAvailableDeliveries =
    onCall(
        async request => {

            try {

                return await getAvailableDeliveries(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Available deliveries error:",
                    error
                );

                throw toCallableError(error, "Unable to load available deliveries.");

            }

        }
    );


/*
    =========================================
    PARTNER LOCATION
    ONLINE / OFFLINE
    AVAILABILITY
    =========================================
*/

const {
    updatePartnerLocation
} = require("./partnerLocation");


exports.updatePartnerLocation =
    onCall(
        async request => {

            try {

                return await updatePartnerLocation(
                    request.data,
                    {
                        auth:
                            request.auth
                    }
                );

            }
            catch(error) {

                console.error(
                    "Partner location update error:",
                    error
                );

                throw toCallableError(error, "Unable to update partner location.");

            }

        }
    );


exports.ensureReferralCode = onCall(async request => {
    try {
        return await referralCodes.ensureReferralCode(
            request.data || {},
            { auth: request.auth }
        );
    } catch (error) {
        console.error("Referral code initialization error:", error);
        throw toCallableError(error, "Unable to initialize referral code.");
    }
});
