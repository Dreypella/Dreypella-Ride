"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
    initializeTestEnvironment,
    assertFails,
    assertSucceeds
} = require("@firebase/rules-unit-testing");
const {
    doc,
    setDoc,
    getDoc,
    updateDoc,
    collection,
    query,
    where,
    getDocs
} = require("firebase/firestore");

const projectId = "demo-dreypella-rules-test";
const rules = fs.readFileSync(path.resolve(__dirname, "../firestore.rules"), "utf8");

async function seed(environment, callback) {
    await environment.withSecurityRulesDisabled(async context => {
        await callback(context.firestore());
    });
}

async function main() {
    const environment = await initializeTestEnvironment({
        projectId,
        firestore: { rules }
    });

    try {
        await seed(environment, async db => {
            await setDoc(doc(db, "users/admin"), {
                uid: "admin",
                role: "ADMIN",
                accountStatus: "ACTIVE"
            });
            await setDoc(doc(db, "users/customer"), {
                uid: "customer",
                role: "CUSTOMER",
                accountStatus: "ACTIVE",
                referralCode: "DRPCUSTOMER01",
                name: "Customer"
            });
            await setDoc(doc(db, "users/vendor"), {
                uid: "vendor",
                role: "VENDOR",
                accountStatus: "ACTIVE",
                referralCode: "DRPVENDOR0001",
                name: "Vendor"
            });
            await setDoc(doc(db, "users/ambassador"), {
                uid: "ambassador",
                role: "AMBASSADOR",
                accountStatus: "ACTIVE",
                referralCode: "DRPAMBASSADOR1",
                name: "Ambassador"
            });
            await setDoc(doc(db, "vendors/vendor"), {
                uid: "vendor",
                ownerId: "vendor",
                status: "APPROVED",
                applicationStatus: "APPROVED",
                storeName: "Vendor Store"
            });
            await setDoc(doc(db, "users/suspended-vendor"), {
                uid: "suspended-vendor",
                role: "VENDOR",
                accountStatus: "ACTIVE"
            });
            await setDoc(doc(db, "vendors/suspended-vendor"), {
                uid: "suspended-vendor",
                ownerId: "suspended-vendor",
                status: "SUSPENDED",
                applicationStatus: "SUSPENDED"
            });
            await setDoc(doc(db, "marketplaceOrders/order-1"), {
                customerId: "customer",
                vendorId: "vendor",
                status: "PENDING",
                orderStatus: "PENDING",
                paymentStatus: "PAID",
                subtotal: 1000,
                total: 1050
            });
            await setDoc(doc(db, "marketplaceOrders/order-other"), {
                customerId: "another-customer",
                vendorId: "another-vendor",
                status: "PENDING",
                orderStatus: "PENDING",
                paymentStatus: "PAID",
                subtotal: 2000,
                total: 2100
            });
            await setDoc(doc(db, "users/vendor-multi"), {
                uid: "vendor-multi",
                role: "VENDOR",
                accountStatus: "ACTIVE"
            });
            await setDoc(doc(db, "vendors/vendor-multi"), {
                uid: "vendor-multi",
                ownerId: "vendor-multi",
                status: "APPROVED"
            });
            await setDoc(doc(db, "marketplaceOrders/order-multi"), {
                customerId: "customer",
                vendorId: null,
                vendorIds: ["vendor", "vendor-multi"],
                status: "AWAITING_VENDOR_CONFIRMATION",
                orderStatus: "AWAITING_VENDOR_CONFIRMATION",
                paymentStatus: "NOT_DUE",
                total: null
            });
            await setDoc(doc(db, "marketplaceOrders/order-multi/vendorFulfilments/vendor"), {
                vendorId: "vendor",
                status: "PENDING_CONFIRMATION"
            });
            await setDoc(doc(db, "marketplaceOrders/order-multi/vendorFulfilments/vendor-multi"), {
                vendorId: "vendor-multi",
                status: "PENDING_CONFIRMATION"
            });
            await setDoc(doc(db, "users/partner"), {
                uid: "partner",
                role: "DRIVER",
                accountStatus: "ACTIVE"
            });
            await setDoc(doc(db, "marketplaceDeliveryJobs/job-1"), {
                orderId: "job-1",
                customerId: "customer",
                assignedPartnerId: "partner",
                status: "PARTNER_ASSIGNED"
            });
            await setDoc(doc(db, "marketplaceDeliveryJobSecrets/job-1"), {
                deliveryOtpHash: "private-test-hash"
            });
            await setDoc(doc(db, "marketplaceDeliverySettlements/job-1"), {
                orderId: "job-1",
                amount: 650
            });
            await setDoc(doc(db, "whatsappConversations/private-conversation-key"), {
                customerPhone: "2348000000000",
                state: "AWAITING_PICKUP"
            });
            await setDoc(doc(db, "whatsappInboundMessages/private-message-key"), {
                sender: "2348000000000",
                text: "delivery"
            });
            await setDoc(doc(db, "whatsappDeliveryRequests/private-request-key"), {
                status: "CREATED",
                deliveryId: "delivery-private"
            });
            await setDoc(doc(db, "whatsappPaymentSessions/delivery-private"), {
                status: "READY",
                reference: "private-reference"
            });
            await setDoc(doc(db, "products/other-vendor-product"), {
                vendorId: "another-vendor",
                status: "PENDING_REVIEW",
                name: "Private pending product",
                vendorPrice: 1000,
                stockQuantity: 2
            });
            await setDoc(doc(db, "vendorEarnings/earning-1"), {
                vendorId: "vendor",
                vendorGross: 1000,
                platformFee: 50,
                status: "PENDING_SETTLEMENT",
                settlementStatus: "PENDING"
            });
            await setDoc(doc(db, "vendorPayoutRequests/earning-1"), {
                vendorId: "vendor",
                earningId: "earning-1",
                amount: 1000,
                bankName: "Test Bank",
                accountNumber: "1234567890",
                status: "PENDING"
            });
            await setDoc(doc(db, "pushTokens/token-1"), {
                userId: "customer",
                token: "private-fcm-token"
            });
            await setDoc(doc(db, "settings/pricing"), {
                baseDeliveryFare: 100,
                pricePerKm: 25
            });
            await setDoc(doc(db, "referrals/ref-1"), {
                referrerUserId: "ambassador",
                referredUserId: "customer",
                status: "ACTIVE"
            });
            await setDoc(doc(db, "referrals/ref-2"), {
                referrerUserId: "vendor",
                referredUserId: "customer",
                status: "ACTIVE"
            });
            await setDoc(doc(db, "marketplaceCategories/snacks"), {
                name: "Snacks",
                active: true
            });
            await setDoc(doc(db, "adminAuditLogs/admin-event"), {
                action: "TEST_ADMIN_EVENT",
                adminId: "admin"
            });
            await setDoc(doc(db, "withdrawals/withdrawal-1"), {
                userId: "customer",
                amount: 500,
                status: "PENDING"
            });
            await setDoc(doc(db, "auditLogs/audit-1"), {
                action: "TEST_AUDIT_EVENT"
            });
            await setDoc(doc(db, "expenses/expense-1"), {
                amount: 100,
                description: "Test expense"
            });
        });

        const customer = environment.authenticatedContext("customer").firestore();
        const vendor = environment.authenticatedContext("vendor").firestore();
        const admin = environment.authenticatedContext("admin").firestore();
        const ambassador = environment.authenticatedContext("ambassador").firestore();
        const suspendedVendor = environment.authenticatedContext("suspended-vendor").firestore();
        const multiVendor = environment.authenticatedContext("vendor-multi").firestore();
        const partner = environment.authenticatedContext("partner").firestore();
        const outsider = environment.authenticatedContext("outsider").firestore();

        await assertSucceeds(updateDoc(doc(customer, "users/customer"), {
            name: "Updated Customer"
        }));
        await assertFails(updateDoc(doc(customer, "users/customer"), {
            referralCode: "DRPSTOLEN0001"
        }));
        await assertFails(updateDoc(doc(customer, "users/customer"), {
            role: "ADMIN"
        }));

        await assertSucceeds(setDoc(doc(customer, "wallets/customer"), {
            userId: "customer",
            availableBalance: 0,
            pendingBalance: 0,
            pendingWithdrawal: 0,
            totalEarnings: 0,
            totalSpent: 0,
            withdrawableBalance: 0,
            currency: "NGN",
            status: "ACTIVE"
        }));
        await assertFails(updateDoc(doc(customer, "wallets/customer"), {
            availableBalance: 100000
        }));
        await assertFails(getDoc(doc(customer, "wallets/vendor")));

        await assertSucceeds(updateDoc(doc(vendor, "vendors/vendor"), {
            storeName: "Updated Vendor Store"
        }));
        await assertFails(updateDoc(doc(vendor, "vendors/vendor"), {
            status: "SUSPENDED"
        }));
        await assertFails(getDoc(doc(customer, "vendors/vendor")));
        await assertSucceeds(getDoc(doc(admin, "vendors/vendor")));

        await assertSucceeds(setDoc(doc(vendor, "products/vendor-product"), {
            vendorId: "vendor",
            name: "Test Product",
            status: "PENDING_REVIEW",
            vendorPrice: 1000,
            stockQuantity: 3
        }));
        await assertFails(updateDoc(doc(vendor, "products/vendor-product"), {
            marketplaceSlideEnabled: true
        }));
        await assertFails(setDoc(doc(vendor, "products/vendor-self-approved"), {
            vendorId: "vendor",
            name: "Unreviewed Product",
            status: "APPROVED",
            vendorPrice: 1000,
            stockQuantity: 3
        }));
        await assertFails(setDoc(doc(suspendedVendor, "products/suspended-vendor-product"), {
            vendorId: "suspended-vendor",
            name: "Suspended Vendor Product",
            status: "PENDING_REVIEW",
            vendorPrice: 1000,
            stockQuantity: 3
        }));

        await assertSucceeds(getDocs(query(
            collection(vendor, "marketplaceOrders"),
            where("vendorId", "==", "vendor")
        )));
        await assertSucceeds(getDoc(doc(customer, "marketplaceOrders/order-1")));
        await assertSucceeds(getDoc(doc(vendor, "marketplaceOrders/order-1")));
        await assertFails(getDoc(doc(customer, "marketplaceOrders/order-other")));
        await assertFails(getDoc(doc(vendor, "marketplaceOrders/order-other")));
        await assertSucceeds(getDoc(doc(admin, "marketplaceOrders/order-other")));
        await assertSucceeds(getDoc(doc(vendor, "marketplaceOrders/order-multi")));
        await assertSucceeds(getDoc(doc(multiVendor, "marketplaceOrders/order-multi")));
        await assertSucceeds(getDoc(doc(customer, "marketplaceOrders/order-multi")));
        await assertFails(getDoc(doc(ambassador, "marketplaceOrders/order-multi")));
        await assertFails(getDoc(doc(outsider, "marketplaceOrders/order-multi")));
        await assertSucceeds(getDoc(doc(vendor, "marketplaceOrders/order-multi/vendorFulfilments/vendor")));
        await assertFails(getDoc(doc(vendor, "marketplaceOrders/order-multi/vendorFulfilments/vendor-multi")));
        await assertSucceeds(getDoc(doc(multiVendor, "marketplaceOrders/order-multi/vendorFulfilments/vendor-multi")));
        await assertSucceeds(getDoc(doc(customer, "marketplaceOrders/order-multi/vendorFulfilments/vendor-multi")));
        await assertSucceeds(getDoc(doc(admin, "marketplaceDeliveryJobs/job-1")));
        await assertSucceeds(getDoc(doc(customer, "marketplaceDeliveryJobs/job-1")));
        await assertSucceeds(getDoc(doc(partner, "marketplaceDeliveryJobs/job-1")));
        await assertFails(getDoc(doc(outsider, "marketplaceDeliveryJobs/job-1")));
        await assertFails(getDoc(doc(partner, "marketplaceDeliveryJobSecrets/job-1")));
        await assertFails(getDoc(doc(admin, "marketplaceDeliveryJobSecrets/job-1")));
        await assertSucceeds(getDoc(doc(admin, "marketplaceDeliverySettlements/job-1")));
        await assertFails(getDoc(doc(partner, "marketplaceDeliverySettlements/job-1")));
        await assertFails(getDoc(doc(customer, "whatsappConversations/private-conversation-key")));
        await assertFails(getDoc(doc(admin, "whatsappConversations/private-conversation-key")));
        await assertFails(getDoc(doc(customer, "whatsappInboundMessages/private-message-key")));
        await assertFails(getDoc(doc(admin, "whatsappDeliveryRequests/private-request-key")));
        await assertFails(getDoc(doc(admin, "whatsappPaymentSessions/delivery-private")));
        await assertSucceeds(getDoc(doc(vendor, "vendorEarnings/earning-1")));
        await assertFails(getDoc(doc(customer, "vendorEarnings/earning-1")));
        await assertSucceeds(getDoc(doc(admin, "vendorEarnings/earning-1")));
        await assertSucceeds(getDoc(doc(vendor, "vendorPayoutRequests/earning-1")));
        await assertSucceeds(getDoc(doc(admin, "vendorPayoutRequests/earning-1")));
        await assertFails(getDoc(doc(customer, "vendorPayoutRequests/earning-1")));
        await assertFails(getDoc(doc(ambassador, "vendorPayoutRequests/earning-1")));
        await assertFails(setDoc(doc(vendor, "vendorPayoutRequests/forged"), {
            vendorId: "vendor", earningId: "earning-1", amount: 1000, status: "PENDING"
        }));
        await assertFails(getDoc(doc(customer, "pushTokens/token-1")));
        await assertFails(getDoc(doc(admin, "pushTokens/token-1")));
        await assertFails(setDoc(doc(customer, "pushTokens/forged"), {
            userId: "customer", token: "forged"
        }));
        await assertFails(getDoc(doc(vendor, "products/other-vendor-product")));
        await assertSucceeds(getDoc(doc(admin, "products/other-vendor-product")));
        await assertFails(updateDoc(doc(vendor, "marketplaceOrders/order-1"), {
            status: "COMPLETED",
            orderStatus: "COMPLETED"
        }));
        await assertFails(setDoc(doc(customer, "marketplaceOrders/client-forged-order"), {
            customerId: "customer",
            vendorId: "vendor",
            paymentStatus: "UNPAID",
            status: "PENDING_PAYMENT",
            orderStatus: "PENDING_PAYMENT",
            subtotal: 1,
            total: 1
        }));
        await assertSucceeds(updateDoc(doc(admin, "marketplaceOrders/order-1"), {
            status: "COMPLETED",
            orderStatus: "COMPLETED"
        }));

        await assertSucceeds(getDoc(doc(customer, "marketplaceCategories/snacks")));
        await assertSucceeds(getDoc(doc(vendor, "marketplaceCategories/snacks")));
        await assertSucceeds(getDoc(doc(ambassador, "marketplaceCategories/snacks")));
        await assertSucceeds(getDoc(doc(admin, "marketplaceCategories/snacks")));
        await assertFails(setDoc(doc(customer, "marketplaceCategories/forged"), { name: "Forged" }));
        await assertSucceeds(setDoc(doc(admin, "marketplaceCategories/admin-created"), { name: "Admin Created" }));

        await assertSucceeds(getDoc(doc(admin, "adminAuditLogs/admin-event")));
        await assertFails(setDoc(doc(admin, "adminAuditLogs/client-forged"), {
            action: "CLIENT_FORGED_ADMIN_EVENT"
        }));
        await assertFails(updateDoc(doc(admin, "adminAuditLogs/admin-event"), {
            action: "CLIENT_EDITED_ADMIN_EVENT"
        }));
        await assertFails(getDoc(doc(customer, "adminAuditLogs/admin-event")));
        await assertFails(getDoc(doc(vendor, "adminAuditLogs/admin-event")));
        await assertFails(getDoc(doc(ambassador, "adminAuditLogs/admin-event")));
        await assertSucceeds(getDoc(doc(admin, "withdrawals/withdrawal-1")));
        await assertFails(getDoc(doc(customer, "withdrawals/withdrawal-1")));
        await assertSucceeds(getDoc(doc(admin, "auditLogs/audit-1")));
        await assertFails(getDoc(doc(vendor, "auditLogs/audit-1")));
        await assertSucceeds(getDoc(doc(admin, "expenses/expense-1")));
        await assertFails(getDoc(doc(ambassador, "expenses/expense-1")));

        await assertSucceeds(getDocs(query(
            collection(ambassador, "referrals"),
            where("referrerUserId", "==", "ambassador")
        )));
        await assertFails(getDoc(doc(ambassador, "referrals/ref-2")));

        await assertSucceeds(getDoc(doc(admin, "users/customer")));
        await assertSucceeds(getDoc(doc(admin, "settings/pricing")));
        await assertFails(getDoc(doc(customer, "settings/pricing")));
        await assertFails(getDoc(doc(vendor, "settings/pricing")));
        await assertFails(getDoc(doc(ambassador, "settings/pricing")));
        await assertFails(setDoc(doc(customer, "deliveries/client-forged-delivery"), {
            customerId: "customer",
            partnerId: null,
            status: "PAYMENT_PENDING",
            paymentStatus: "PAYMENT_PENDING",
            customerPrice: 50
        }));

        console.log("PASS: customer profile and wallet permissions are restricted correctly");
        console.log("PASS: delivery records and quoted prices can only be created by the server");
        console.log("PASS: vendor profile and product permissions enforce role, approval, and review");
        console.log("PASS: Marketplace orders are server-authoritative; vendor cannot bypass fulfilment callables");
        console.log("PASS: Marketplace categories are publicly readable and Admin-managed");
        console.log("PASS: Ambassador referral visibility is limited to their own referrals");
        console.log("PASS: Admin access and customer pricing restrictions are enforced");
    } finally {
        await environment.cleanup();
    }
}

main().catch(error => {
    console.error("Firestore rules emulator tests failed:", error);
    process.exitCode = 1;
});
