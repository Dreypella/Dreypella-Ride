"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
    initializeTestEnvironment,
    assertFails,
    assertSucceeds
} = require("@firebase/rules-unit-testing");
const { doc, setDoc } = require("firebase/firestore");
const { ref, uploadBytes, getBytes, deleteObject } = require("firebase/storage");

const projectId = "demo-dreypella-storage-test";
const firestoreRules = fs.readFileSync(path.resolve(__dirname, "../firestore.rules"), "utf8");
const storageRules = fs.readFileSync(path.resolve(__dirname, "../storage.rules"), "utf8");

async function main() {
    const environment = await initializeTestEnvironment({
        projectId,
        firestore: { rules: firestoreRules },
        storage: { rules: storageRules }
    });

    try {
        await environment.withSecurityRulesDisabled(async context => {
            const db = context.firestore();
            await setDoc(doc(db, "users/vendor"), { role: "VENDOR", accountStatus: "ACTIVE" });
            await setDoc(doc(db, "vendors/vendor"), { status: "APPROVED" });
            await setDoc(doc(db, "users/suspended-vendor"), { role: "VENDOR", accountStatus: "ACTIVE" });
            await setDoc(doc(db, "vendors/suspended-vendor"), { status: "SUSPENDED" });
            await setDoc(doc(db, "users/customer"), { role: "CUSTOMER", accountStatus: "ACTIVE" });
        });

        const vendorStorage = environment.authenticatedContext("vendor").storage();
        const customerStorage = environment.authenticatedContext("customer").storage();
        const suspendedStorage = environment.authenticatedContext("suspended-vendor").storage();
        const anonymousStorage = environment.unauthenticatedContext().storage();
        const imagePath = "vendor-products/vendor/test-product.png";
        const imageRef = ref(vendorStorage, imagePath);
        const imageBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

        await assertSucceeds(uploadBytes(imageRef, imageBytes, { contentType: "image/png" }));
        await assertSucceeds(getBytes(ref(anonymousStorage, imagePath)));
        await assertSucceeds(getBytes(ref(customerStorage, imagePath)));
        await assertSucceeds(deleteObject(imageRef));

        await assertFails(uploadBytes(
            ref(customerStorage, "vendor-products/vendor/forged.png"),
            imageBytes,
            { contentType: "image/png" }
        ));
        await assertFails(uploadBytes(
            ref(customerStorage, "vendor-products/customer/own-folder.png"),
            imageBytes,
            { contentType: "image/png" }
        ));
        await assertFails(uploadBytes(
            ref(suspendedStorage, "vendor-products/suspended-vendor/blocked.png"),
            imageBytes,
            { contentType: "image/png" }
        ));
        await assertFails(uploadBytes(
            ref(vendorStorage, "vendor-products/vendor/not-an-image.txt"),
            new Uint8Array([1, 2, 3]),
            { contentType: "text/plain" }
        ));
        await assertFails(uploadBytes(
            ref(vendorStorage, "vendor-products/vendor/too-large.png"),
            new Uint8Array(5 * 1024 * 1024 + 1),
            { contentType: "image/png" }
        ));

        console.log("PASS: approved vendors can upload product images to their own folder");
        console.log("PASS: product images are publicly readable for Marketplace display");
        console.log("PASS: customers cannot upload into any vendor product-image folder");
        console.log("PASS: suspended vendors cannot upload product images");
        console.log("PASS: non-image files and files larger than 5 MB are rejected");
    } finally {
        await environment.cleanup();
    }
}

main().catch(error => {
    console.error("Storage rules emulator tests failed:", error);
    process.exitCode = 1;
});
