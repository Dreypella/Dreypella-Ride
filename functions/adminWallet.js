/* ======================================================== DREYPELLA RIDE ADMIN WALLET BACKEND ======================================================== FILE: functions/admin/adminWallet.js PURPOSE: - Secure admin wallet statistics - Wallet balance summary - Transaction summary - Withdrawal summary - User wallet lookup - Financial audit information IMPORTANT: This file runs on Firebase Cloud Functions. Never expose Firebase Admin SDK credentials to the browser. ======================================================== */ const functions = require("firebase-functions"); const admin = require("./firebase-admin-compat"); const db = admin.firestore(); /* ===================================================== ADMIN AUTHORIZATION ===================================================== */ async function requireAdmin(context) {
    if (!context.auth) {
        throw new functions.https.HttpsError(
            "unauthenticated",
            "You must be logged in."
        );
    }

    const adminUid = context.auth.uid;

    const userRef = db
        .collection("users")
        .doc(adminUid);

    const userSnap = await userRef.get();

    if (!userSnap.exists) {
        throw new functions.https.HttpsError(
            "permission-denied",
            "Admin access is required."
        );
    }

    const userData = userSnap.data();

    if (
        userData.role !== "ADMIN" &&
        userData.role !== "SUPER_ADMIN"
    ) {
        throw new functions.https.HttpsError(
            "permission-denied",
            "Admin access is required."
        );
    }

    return {
        uid: adminUid,
        ...userData
    };
}

/* ===================================================== GET WALLET SUMMARY ===================================================== */ exports.getAdminWalletSummary = functions.https.onCall( async (data, context) => { await requireAdmin( context ); try { const walletsSnapshot = await db .collection("wallets") .get(); let totalAvailable = 0; let totalReserved = 0; let totalWallets = 0; walletsSnapshot.forEach( function(doc) { const wallet = doc.data(); totalAvailable += Number( wallet.availableBalance || 0 ); totalReserved += Number( wallet.pendingWithdrawal || 0 ); totalWallets++; } ); return { success: true, totalWallets: totalWallets, totalAvailableBalance: totalAvailable, totalReservedBalance: totalReserved, totalWalletBalance: totalAvailable + totalReserved }; } catch(error) { console.error( "Wallet summary error:", error ); throw new functions.https.HttpsError( "internal", "Unable to load wallet summary." ); } } ); /* ===================================================== GET WITHDRAWAL SUMMARY ===================================================== */ exports.getAdminWithdrawalSummary = functions.https.onCall( async (data, context) => { await requireAdmin( context ); try { const snapshot = await db .collection("withdrawals") .get(); let pendingAmount = 0; let approvedAmount = 0; let declinedAmount = 0; let pendingCount = 0; let approvedCount = 0; let declinedCount = 0; snapshot.forEach( function(doc) { const withdrawal = doc.data(); const amount = Number( withdrawal.amount || 0 ); const status = String( withdrawal.status || "" ).toUpperCase(); if ( status === "PENDING" ) { pendingAmount += amount; pendingCount++; } else if ( status === "APPROVED" || status === "COMPLETED" ) { approvedAmount += amount; approvedCount++; } else if ( status === "DECLINED" ) { declinedAmount += amount; declinedCount++; } } ); return { success: true, pendingAmount, approvedAmount, declinedAmount, pendingCount, approvedCount, declinedCount }; } catch(error) { console.error( "Withdrawal summary error:", error ); throw new functions.https.HttpsError( "internal", "Unable to load withdrawal summary." ); } } ); /* ===================================================== GET TRANSACTION SUMMARY ===================================================== */ exports.getAdminTransactionSummary = functions.https.onCall( async (data, context) => { await requireAdmin( context ); try { const snapshot = await db .collection( "walletTransactions" ) .get(); let totalTransactions = 0; let totalCredits = 0; let totalDebits = 0; let successfulTransactions = 0; let pendingTransactions = 0; let failedTransactions = 0; snapshot.forEach( function(doc) { const transaction = doc.data(); const amount = Number( transaction.amount || 0 ); const direction = String( transaction.direction || "" ).toUpperCase(); const status = String( transaction.status || "" ).toUpperCase(); totalTransactions++; if ( direction === "CREDIT" ) { totalCredits += amount; } if ( direction === "DEBIT" ) { totalDebits += amount; } if ( status === "SUCCESS" || status === "COMPLETED" || status === "APPROVED" ) { successfulTransactions++; } if ( status === "PENDING" ) { pendingTransactions++; } if ( status === "FAILED" ) { failedTransactions++; } } ); return { success: true, totalTransactions, totalCredits, totalDebits, successfulTransactions, pendingTransactions, failedTransactions }; } catch(error) { console.error( "Transaction summary error:", error ); throw new functions.https.HttpsError( "internal", "Unable to load transaction summary." ); } } ); /* ===================================================== GET USER WALLET ===================================================== */ exports.getAdminUserWallet = functions.https.onCall( async (data, context) => { await requireAdmin( context ); const userId = data.userId; if ( typeof userId !== "string" || !userId.trim() ) { throw new functions.https.HttpsError( "invalid-argument", "A valid user ID is required." ); } try { const walletRef = db .collection("wallets") .doc(userId); const walletSnap = await walletRef.get(); if ( !walletSnap.exists ) { throw new functions.https.HttpsError( "not-found", "Wallet not found." ); } const wallet = walletSnap.data(); return { success: true, wallet: { userId, availableBalance: Number( wallet.availableBalance || 0 ), pendingWithdrawal: Number( wallet.pendingWithdrawal || 0 ), currency: wallet.currency || "NGN", status: wallet.status || "ACTIVE" } }; } catch(error) { console.error( "User wallet lookup error:", error ); if ( error instanceof functions.https.HttpsError ) { throw error; } throw new functions.https.HttpsError( "internal", "Unable to retrieve wallet." ); } } ); /* ===================================================== GET USER TRANSACTIONS ===================================================== */ exports.getAdminUserTransactions = functions.https.onCall( async (data, context) => { await requireAdmin( context ); const userId = data.userId; if ( typeof userId !== "string" || !userId.trim() ) { throw new functions.https.HttpsError( "invalid-argument", "A valid user ID is required." ); } try { const snapshot = await db .collection( "walletTransactions" ) .where( "userId", "==", userId ) .orderBy( "createdAt", "desc" ) .limit(100) .get(); const transactions = []; snapshot.forEach( function(doc) { const transaction = doc.data(); transactions.push({ id: doc.id, transactionId: transaction.transactionId || doc.id, type: transaction.type || null, direction: transaction.direction || null, amount: Number( transaction.amount || 0 ), status: transaction.status || null, reference: transaction.reference || null, description: transaction.description || null, orderId: transaction.orderId || null, bookingId: transaction.bookingId || null, withdrawalId: transaction.withdrawalId || null, createdAt: transaction.createdAt || null }); } ); return { success: true, userId, count: transactions.length, transactions }; } catch(error) { console.error( "User transactions error:", error ); throw new functions.https.HttpsError( "internal", "Unable to retrieve transactions." ); } } ); /* ===================================================== GET RECENT TRANSACTIONS ===================================================== */ exports.getAdminRecentTransactions = functions.https.onCall( async (data, context) => { await requireAdmin( context ); const requestedLimit = Number( data.limit || 50 ); const limit = Math.min( Math.max( requestedLimit, 1 ), 100 ); try { const snapshot = await db .collection( "walletTransactions" ) .orderBy( "createdAt", "desc" ) .limit( limit ) .get(); const transactions = []; snapshot.forEach( function(doc) { transactions.push({ id: doc.id, ...doc.data() }); } ); return { success: true, transactions }; } catch(error) { console.error( "Recent transactions error:", error ); throw new functions.https.HttpsError( "internal", "Unable to retrieve recent transactions." ); } } ); /* ===================================================== FINANCIAL OVERVIEW ===================================================== */ exports.getAdminFinancialOverview = functions.https.onCall( async (data, context) => { await requireAdmin( context ); try { /* * Wallets */ const walletsSnapshot = await db .collection("wallets") .get(); let walletAvailable = 0; let walletReserved = 0; walletsSnapshot.forEach( function(doc) { const wallet = doc.data(); walletAvailable += Number( wallet.availableBalance || 0 ); walletReserved += Number( wallet.pendingWithdrawal || 0 ); } ); /* * Withdrawals */ const withdrawalsSnapshot = await db .collection("withdrawals") .get(); let pendingWithdrawals = 0; let completedWithdrawals = 0; withdrawalsSnapshot.forEach( function(doc) { const withdrawal = doc.data(); const amount = Number( withdrawal.amount || 0 ); const status = String( withdrawal.status || "" ).toUpperCase(); if ( status === "PENDING" ) { pendingWithdrawals += amount; } if ( status === "APPROVED" || status === "COMPLETED" ) { completedWithdrawals += amount; } } ); /* * Transactions */ const transactionsSnapshot = await db .collection( "walletTransactions" ) .get(); let totalCredits = 0; let totalDebits = 0; let transactionCount = 0; transactionsSnapshot.forEach( function(doc) { const transaction = doc.data(); const amount = Number( transaction.amount || 0 ); const direction = String( transaction.direction || "" ).toUpperCase(); transactionCount++; if ( direction === "CREDIT" ) { totalCredits += amount; } if ( direction === "DEBIT" ) { totalDebits += amount; } } ); return { success: true, wallets: { totalAvailable: walletAvailable, totalReserved: walletReserved, totalWalletBalance: walletAvailable + walletReserved }, withdrawals: { pending: pendingWithdrawals, completed: completedWithdrawals }, transactions: { total: transactionCount, credits: totalCredits, debits: totalDebits } }; } catch(error) { console.error( "Financial overview error:", error ); throw new functions.https.HttpsError( "internal", "Unable to load financial overview." ); } } ); 
/* =====================================================
GET ADMIN WITHDRAWALS
===================================================== */

exports.getAdminWithdrawals = functions.https.onCall(
    async (data, context) => {
        await requireAdmin(context);

        try {
            const snapshot = await db
                .collection("withdrawals")
                .orderBy("createdAt", "desc")
                .limit(100)
                .get();

            const withdrawals = [];

            snapshot.forEach((doc) => {
                const withdrawal = doc.data();

                withdrawals.push({
                    id: doc.id,
                    withdrawalId: withdrawal.withdrawalId || doc.id,
                    withdrawalReference:
                        withdrawal.withdrawalReference ||
                        null,
                    userId: withdrawal.userId || null,
                    amount: Number(withdrawal.amount || 0),
                    bankName: withdrawal.bankName || null,
                    accountName:
                        withdrawal.accountName || null,
                    accountNumber:
                        withdrawal.accountNumber || null,
                    status: withdrawal.status || null,
                    adminDecision:
                        withdrawal.adminDecision || null,
                    adminId:
                        withdrawal.adminId || null,
                    adminNote:
                        withdrawal.adminNote || "",
                    transactionId:
                        withdrawal.transactionId || null,
                    createdAt:
                        withdrawal.createdAt || null,
                    updatedAt:
                        withdrawal.updatedAt || null,
                    approvedAt:
                        withdrawal.approvedAt || null,
                    declinedAt:
                        withdrawal.declinedAt || null
                });
            });

            return {
                success: true,
                withdrawals
            };

        } catch (error) {

            console.error(
                "Admin withdrawals error:",
                error
            );

            throw new functions.https.HttpsError(
                "internal",
                "Unable to retrieve withdrawals."
            );
        }
    }
);
