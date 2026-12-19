// ======================================================
// DREYPELLA RIDE
// REGISTRATION SYSTEM
// ======================================================


// ======================================================
// HTML ELEMENTS
// ======================================================

const registerForm =
    document.getElementById("registerForm");

const fullNameInput =
    document.getElementById("fullName");

const emailInput =
    document.getElementById("email");

const phoneInput =
    document.getElementById("phone");

const passwordInput =
    document.getElementById("password");

const roleInput =
    document.getElementById("role");

const referralInput =
    document.getElementById("referralCode");

const registerButton =
    document.getElementById("registerButton");

const registerMessage =
    document.getElementById("registerMessage");

const termsAgreement =
    document.getElementById("termsAgreement");

const privacyAgreement =
    document.getElementById("privacyAgreement");

const partnerAgreementBox =
    document.getElementById("partnerAgreementBox");

const partnerAgreement =
    document.getElementById("partnerAgreement");

const partnerRoles = [
    "AMBASSADOR",
    "VENDOR",
    "WALKER",
    "RIDER",
    "DRIVER"
];

function updatePartnerAgreementVisibility() {

    const isPartner =
        partnerRoles.includes(roleInput.value);

    partnerAgreementBox.hidden = !isPartner;

    if (!isPartner) {
        partnerAgreement.checked = false;
    }
}

const registrationParams = new URLSearchParams(window.location.search);
const requestedRole = registrationParams.get("role");
const incomingReferralCode = registrationParams.get("ref") || registrationParams.get("referralCode");
if (incomingReferralCode) referralInput.value = incomingReferralCode.trim().toUpperCase();
if (requestedRole && Array.from(roleInput.options).some(option => option.value === requestedRole.toUpperCase())) {
    roleInput.value = requestedRole.toUpperCase();
}

roleInput.addEventListener(
    "change",
    updatePartnerAgreementVisibility
);

updatePartnerAgreementVisibility();



// ======================================================
// MESSAGE
// ======================================================

function showMessage(message, type) {

    registerMessage.textContent = message;

    registerMessage.className = "";

    if (type) {

        registerMessage.classList.add(type);

    }

}


// ======================================================
// PHONE NUMBER
// ======================================================

function normalizePhone(phone) {

    phone = phone.trim();


    // 08012345678
    // becomes
    // +2348012345678

    if (phone.startsWith("0")) {

        return "+234" + phone.substring(1);

    }


    // 2348012345678
    // becomes
    // +2348012345678

    if (phone.startsWith("234")) {

        return "+" + phone;

    }


    return phone;

}


// ======================================================
// FORM VALIDATION
// ======================================================

function validateForm() {

    const name =
        fullNameInput.value.trim();

    const email =
        emailInput.value.trim();

    const phone =
        phoneInput.value.trim();

    const password =
        passwordInput.value;

    const role =
        roleInput.value;


    if (name.length < 3) {

        showMessage(
            "Please enter your full name.",
            "error"
        );

        return false;

    }


    if (!email) {

        showMessage(
            "Please enter your email address.",
            "error"
        );

        return false;

    }


    if (!phone) {

        showMessage(
            "Please enter your phone number.",
            "error"
        );

        return false;

    }


    if (password.length < 6) {

        showMessage(
            "Password must contain at least 6 characters.",
            "error"
        );

        return false;

    }


    if (!role) {

        showMessage(
            "Please select an account type.",
            "error"
        );

        return false;

    }


    if (!termsAgreement.checked) {

        showMessage(
            "Please agree to the Dreypella Ride Terms & Conditions.",
            "error"
        );

        return false;

    }


    if (!privacyAgreement.checked) {

        showMessage(
            "Please agree to the Dreypella Ride Privacy Policy.",
            "error"
        );

        return false;

    }


    if (
        partnerRoles.includes(role) &&
        !partnerAgreement.checked
    ) {

        showMessage(
            "Please agree to the Dreypella Ride Partner Agreement.",
            "error"
        );

        return false;

    }


    return true;

}


// ======================================================
// REGISTER USER
// ======================================================

registerForm.addEventListener(
    "submit",
    async function(event) {

        event.preventDefault();


        // ----------------------------------------------
        // VALIDATE
        // ----------------------------------------------

        if (!validateForm()) {

            return;

        }


        // ----------------------------------------------
        // GET FORM DATA
        // ----------------------------------------------

        const fullName =
            fullNameInput.value.trim();

        const email =
            emailInput.value
                .trim()
                .toLowerCase();

        const phone =
            normalizePhone(
                phoneInput.value
            );

        const password =
            passwordInput.value;

        const role =
            roleInput.value;

        const referralCode =
            referralInput.value
                .trim()
                .toUpperCase();


        // ----------------------------------------------
        // DISABLE BUTTON
        // ----------------------------------------------

        registerButton.disabled = true;

        registerButton.textContent =
            "CREATING ACCOUNT...";


        try {

            // ==========================================
            // 1. CREATE FIREBASE AUTH ACCOUNT
            // ==========================================

            const userCredential =
                await dreypellaAuth
                    .createUserWithEmailAndPassword(
                        email,
                        password
                    );


            const user =
                userCredential.user;

            const uid =
                user.uid;

            let referrerUid = null;
            if (referralCode) {
                const referralCodeSnapshot = await dreypellaDB
                    .collection("referralCodes")
                    .doc(referralCode)
                    .get();

                const referralCodeData = referralCodeSnapshot.exists
                    ? referralCodeSnapshot.data()
                    : null;

                if (!referralCodeData || !referralCodeData.userId || referralCodeData.userId === uid) {
                    await user.delete();
                    throw new Error("The referral code is invalid or cannot be used by its owner.");
                }

                const referrerSnapshot = await dreypellaDB
                    .collection("users")
                    .doc(referralCodeData.userId)
                    .get();

                const referrer = referrerSnapshot.exists ? referrerSnapshot.data() : null;
                if (
                    !referrer ||
                    String(referrer.accountStatus || "").toUpperCase() !== "ACTIVE" ||
                    referrer.suspended === true ||
                    referrer.disabled === true
                ) {
                    await user.delete();
                    throw new Error("The referral code owner is not currently eligible.");
                }

                referrerUid = referralCodeData.userId;
            }

            const ownReferralCode = "DRP" + uid.toUpperCase();


            console.log(
                "Dreypella User UID:",
                uid
            );


            // ==========================================
            // 2. CREATE USER DOCUMENT
            // ==========================================

            await dreypellaDB
                .collection("users")
                .doc(uid)
                .set({

                    uid: uid,

                    name: fullName,

                    email: email,

                    phone: phone,

                    role: role,

                    referralCode: ownReferralCode,

                    referredBy: referrerUid,

                    referredByCode: referralCode || null,

                    accountStatus: "ACTIVE",

                    verificationStatus:
                        "UNVERIFIED",

                    emailVerified: false,

                    phoneVerified: false,

                    profileCompleted: false,

                    // ==========================================
                    // AGREEMENT ACCEPTANCE RECORDS
                    // ==========================================

                    termsAccepted: true,

                    termsVersion: "1.0",

                    termsAcceptedAt:
                        firebase.firestore
                            .FieldValue
                            .serverTimestamp(),

                    privacyAccepted: true,

                    privacyVersion: "1.0",

                    privacyAcceptedAt:
                        firebase.firestore
                            .FieldValue
                            .serverTimestamp(),

                    partnerAgreementAccepted:
                        partnerRoles.includes(role),

                    partnerAgreementVersion:
                        partnerRoles.includes(role)
                            ? "1.0"
                            : null,

                    partnerAgreementAcceptedAt:
                        partnerRoles.includes(role)
                            ? firebase.firestore
                                .FieldValue
                                .serverTimestamp()
                            : null,

                    agreementRole: role,

                    createdAt:
                        firebase.firestore
                            .FieldValue
                            .serverTimestamp(),

                    updatedAt:
                        firebase.firestore
                            .FieldValue
                            .serverTimestamp()

                });


            // ==========================================
            // VENDOR APPLICATION / STORE PROFILE
            // ==========================================

            if (role === "VENDOR") {
                await dreypellaDB
                    .collection("vendors")
                    .doc(uid)
                    .set({
                        uid,
                        ownerId: uid,
                        ownerName: fullName,
                        name: fullName,
                        businessName: fullName + "'s Store",
                        storeName: fullName + "'s Store",
                        email,
                        phone,
                        category: "GENERAL",
                        businessType: "GENERAL",
                        status: "PENDING",
                        applicationStatus: "PENDING",
                        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
            }


            // ==========================================
            // CREATE THE USER'S OWN REFERRAL CODE
            // ==========================================

            await dreypellaDB
                .collection("referralCodes")
                .doc(ownReferralCode)
                .set({
                    code: ownReferralCode,
                    userId: uid,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });


            // ==========================================
            // 3. CREATE USER WALLET
            // ==========================================

            await dreypellaDB
                .collection("wallets")
                .doc(uid)
                .set({

                    userId: uid,

                    availableBalance: 0,

                    pendingBalance: 0,

                    pendingWithdrawal: 0,

                    totalEarnings: 0,

                    totalSpent: 0,

                    withdrawableBalance: 0,

                    currency: "NGN",

                    status: "ACTIVE",

                    createdAt:
                        firebase.firestore
                            .FieldValue
                            .serverTimestamp(),

                    updatedAt:
                        firebase.firestore
                            .FieldValue
                            .serverTimestamp()

                });


            // ==========================================
            // 4. CREATE REFERRAL RECORD
            // ==========================================

            if (referralCode && referrerUid) {
                await dreypellaDB
                    .collection("referrals")
                    .add({
                        referredUserId: uid,
                        referrerUserId: referrerUid,
                        referralCode,
                        referredRole: role,
                        status: "ACTIVE",
                        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
            }


            // ==========================================
            // 5. SEND EMAIL VERIFICATION
            // ==========================================

            await user.sendEmailVerification();

            await dreypellaAuth.signOut();


            // ==========================================
            // 6. SUCCESS
            // ==========================================

            showMessage(
                "Account created successfully. Please check your email to verify your account.",
                "success"
            );


            // Clear password
            passwordInput.value = "";


            // ==========================================
            // 7. GO TO LOGIN
            // ==========================================

            setTimeout(
                function() {

                    window.location.href =
                        "login.html";

                },
                3000
            );


        }

        catch (error) {

            console.error(
                "Dreypella registration error:",
                error
            );


            let message =
                "Unable to create your account. Please try again.";


            switch (error.code) {

                case "auth/email-already-in-use":

                    message =
                        "This email already has an account.";

                    break;


                case "auth/invalid-email":

                    message =
                        "Please enter a valid email address.";

                    break;


                case "auth/weak-password":

                    message =
                        "Password must contain at least 6 characters.";

                    break;


                case "auth/operation-not-allowed":

                    message =
                        "Email/password authentication is not enabled in Firebase.";

                    break;


                case "auth/network-request-failed":

                    message =
                        "Network connection failed. Check your internet.";

                    break;


                case "permission-denied":

                    message =
                        "Firestore permission denied. Check your Firestore rules.";

                    break;

            }


            showMessage(
                message,
                "error"
            );

        }


        finally {

            registerButton.disabled = false;

            registerButton.textContent =
                "CREATE ACCOUNT";

        }

    }
);