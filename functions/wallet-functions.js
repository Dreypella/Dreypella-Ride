const functions =
    require("firebase-functions");

const admin =
    require("./firebase-admin-compat");




const {

    createWallet,

    creditWallet,

    debitWallet

} = require("./wallet");


/*
    =========================================
    CREATE WALLET
    =========================================
*/

exports.createUserWallet =
    functions.https.onCall(
        async (
            data,
            context
        ) => {

            if (
                !context.auth
            ) {

                throw new functions
                    .https
                    .HttpsError(
                        "unauthenticated",
                        "Login required."
                    );

            }


            const userId =
                context.auth.uid;


            const profileSnapshot = await admin.firestore()
                .collection("users")
                .doc(userId)
                .get();

            if (!profileSnapshot.exists) {
                throw new functions.https.HttpsError(
                    "failed-precondition",
                    "Complete your account profile before opening a wallet."
                );
            }

            const walletType = String(profileSnapshot.data().role || "").toUpperCase();
            const allowedTypes = [
                "CUSTOMER", "VENDOR", "RIDER", "WALKER", "DRIVER", "AMBASSADOR"
            ];

            if (!allowedTypes.includes(walletType)) {
                throw new functions.https.HttpsError(
                    "failed-precondition",
                    "This account type is not eligible for a Dreypella wallet."
                );
            }

            const requestedType = String(data && data.walletType || walletType).toUpperCase();
            if (requestedType !== walletType) {
                throw new functions.https.HttpsError(
                    "permission-denied",
                    "Wallet type must match the authenticated account role."
                );
            }

            const wallet = await createWallet(userId, walletType);


            return {

                success:
                    true,

                wallet:
                    wallet

            };

        }
    );


/*
    =========================================
    ADMIN-ONLY ADJUSTMENT
    =========================================
*/

exports.adminWalletAdjustment =
    functions.https.onCall(
        async (
            data,
            context
        ) => {

            if (
                !context.auth
            ) {

                throw new functions
                    .https
                    .HttpsError(
                        "unauthenticated",
                        "Login required."
                    );

            }


            /*
                Admin verification should
                ultimately come from your
                Firebase custom claims.
            */

            const userSnapshot =
                await admin
                    .firestore()
                    .collection("users")
                    .doc(
                        context.auth.uid
                    )
                    .get();


            if (
                !userSnapshot.exists ||
                !["ADMIN", "SUPER_ADMIN"].includes(
                    String(userSnapshot.data().role || "").toUpperCase()
                )
            ) {

                throw new functions
                    .https
                    .HttpsError(
                        "permission-denied",
                        "Admin access required."
                    );

            }


            const {

                targetUserId,

                amount,

                type,

                reason

            } = data;


            if (
                !targetUserId ||
                !amount ||
                !reason
            ) {

                throw new functions
                    .https
                    .HttpsError(
                        "invalid-argument",
                        "Incomplete adjustment information."
                    );

            }


            if (
                type === "CREDIT"
            ) {

                return creditWallet({

                    userId:
                        targetUserId,

                    amount:
                        amount,

                    category:
                        "ADJUSTMENT",

                    description:
                        reason,

                    metadata: {

                        performedBy:
                            context.auth.uid

                    }

                });

            }


            if (
                type === "DEBIT"
            ) {

                return debitWallet({

                    userId:
                        targetUserId,

                    amount:
                        amount,

                    category:
                        "ADJUSTMENT",

                    description:
                        reason,

                    metadata: {

                        performedBy:
                            context.auth.uid

                    }

                });

            }


            throw new functions
                .https
                .HttpsError(
                    "invalid-argument",
                    "Invalid adjustment type."
                );

        }
    );