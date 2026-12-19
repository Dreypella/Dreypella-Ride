// =====================================================
// DREYPELLA RIDE
// LOGIN SYSTEM
// =====================================================


// =====================================================
// HTML ELEMENTS
// =====================================================

const loginForm =
    document.getElementById("loginForm");

const emailInput =
    document.getElementById("email");

const passwordInput =
    document.getElementById("password");

const loginButton =
    document.getElementById("loginButton");

const loginMessage =
    document.getElementById("loginMessage");

const togglePassword =
    document.getElementById("togglePassword");

const verifyPanel =
    document.getElementById("verifyPanel");

const verifyText =
    document.getElementById("verifyText");

const resendButton =
    document.getElementById("resendButton");

const verifyMessage =
    document.getElementById("verifyMessage");


// =====================================================
// SHOW MESSAGE
// =====================================================

function showLoginMessage(
    message,
    type = "error"
) {

    loginMessage.textContent =
        message;

    loginMessage.className =
        "message show " + type;

}


// =====================================================
// CLEAR MESSAGE
// =====================================================

function clearLoginMessage() {

    loginMessage.textContent = "";

    loginMessage.className =
        "message";

}


// =====================================================
// SHOW / HIDE PASSWORD
// =====================================================

togglePassword.addEventListener(
    "click",
    function() {

        if (
            passwordInput.type ===
            "password"
        ) {

            passwordInput.type =
                "text";

            togglePassword.textContent =
                "Hide";

        } else {

            passwordInput.type =
                "password";

            togglePassword.textContent =
                "Show";

        }

    }
);


// =====================================================
// GET USER ROLE
// =====================================================

async function getUserRole(uid) {

    const userDocument =
        await dreypellaDB
            .collection("users")
            .doc(uid)
            .get();


    if (!userDocument.exists) {

        throw new Error(
            "USER_DOCUMENT_NOT_FOUND"
        );

    }


    const userData =
        userDocument.data();


    return userData.role;

}


// =====================================================
// ROLE REDIRECTION
// =====================================================

function redirectUser(role) {

    const requestedReturnUrl =
        new URLSearchParams(window.location.search).get("returnUrl") ||
        new URLSearchParams(window.location.search).get("redirect");

    if (role === "CUSTOMER" && requestedReturnUrl) {
        try {
            const requestedTarget = new URL(
                requestedReturnUrl,
                window.location.origin
            );

            const targetPage = requestedTarget.pathname.split("/").pop();

            if (
                requestedTarget.origin === window.location.origin &&
                ["customer-checkout.html", "customer-cart.html"].includes(targetPage)
            ) {
                window.location.replace(requestedTarget.href);
                return;
            }
        } catch (error) {
            console.warn("Ignoring invalid post-login return URL.");
        }
    }

    switch (role) {


        // ---------------------------------------------
        // CUSTOMER
        // ---------------------------------------------

        case "CUSTOMER":

            window.location.href =
                "customer-dashboard.html";

            break;


        // ---------------------------------------------
        // WALKER
        // ---------------------------------------------

        case "WALKER":

            window.location.href =
                "partner-deliveries.html";

            break;


        // ---------------------------------------------
        // RIDER
        // ---------------------------------------------

        case "RIDER":

            window.location.href =
                "partner-deliveries.html";

            break;


        // ---------------------------------------------
        // DRIVER
        // ---------------------------------------------

        case "DRIVER":

            window.location.href =
                "driver-dashboard.html";

            break;


        // ---------------------------------------------
        // VENDOR
        // ---------------------------------------------

        case "VENDOR":

            window.location.href =
                "vendor-dashboard.html";

            break;


        // ---------------------------------------------
        // AMBASSADOR
        // ---------------------------------------------

        case "AMBASSADOR":

            window.location.href =
                "ambassador-dashboard.html";

            break;


        // ---------------------------------------------
        // SUPPORT
        // ---------------------------------------------

        case "SUPPORT":

            // The public support workspace is the implemented support entry point.
            window.location.href =
                "support.html";

            break;


        // ---------------------------------------------
        // ADMIN
        // ---------------------------------------------

        case "ADMIN":

            window.location.href =
                "admin.html";

            break;


        // ---------------------------------------------
        // SUPER ADMIN
        // ---------------------------------------------

        case "SUPER_ADMIN":

            window.location.href =
                "admin.html";

            break;


        // ---------------------------------------------
        // UNKNOWN ROLE
        // ---------------------------------------------

        default:

            throw new Error(
                "UNKNOWN_USER_ROLE"
            );

    }

}


// =====================================================
// LOGIN
// =====================================================

loginForm.addEventListener(
    "submit",
    async function(event) {

        event.preventDefault();


        clearLoginMessage();


        const email =
            emailInput.value
                .trim()
                .toLowerCase();

        const password =
            passwordInput.value;


        // ---------------------------------------------
        // BASIC VALIDATION
        // ---------------------------------------------

        if (!email) {

            showLoginMessage(
                "Please enter your email address."
            );

            return;

        }


        if (!password) {

            showLoginMessage(
                "Please enter your password."
            );

            return;

        }


        // ---------------------------------------------
        // DISABLE BUTTON
        // ---------------------------------------------

        loginButton.disabled = true;

        loginButton.textContent =
            "LOGGING IN...";


        try {


            // =========================================
            // FIREBASE LOGIN
            // =========================================

            const userCredential =
                await dreypellaAuth
                    .signInWithEmailAndPassword(
                        email,
                        password
                    );


            const user =
                userCredential.user;


            // =========================================
            // REFRESH USER INFORMATION
            // =========================================

            await user.reload();


            // =========================================
            // EMAIL VERIFICATION
            // =========================================

            if (!user.emailVerified) {

                showLoginMessage(
                    "You have not verified your email yet. Open the link we sent when you signed up. If the link expired or did not arrive, request a new one below.",
                    "warning"
                );

                showVerifyPanel(email);

                await dreypellaAuth.signOut();

                return;

            }

            hideVerifyPanel();


            // =========================================
            // GET ROLE FROM FIRESTORE
            // =========================================

            const role =
                await getUserRole(
                    user.uid
                );


            console.log(
                "Logged in role:",
                role
            );


            // =========================================
            // REDIRECT
            // =========================================

            showLoginMessage(
                "Login successful. Opening your dashboard...",
                "success"
            );


            setTimeout(
                function() {

                    redirectUser(role);

                },
                500
            );


        }

        catch (error) {

            console.error(
                "Dreypella login error:",
                error
            );


            let message =
                "Unable to login. Please try again.";


            switch (error.code) {


                case "auth/invalid-email":

                    message =
                        "Please enter a valid email address.";

                    break;


                case "auth/user-not-found":

                    message =
                        "No Dreypella account was found with this email.";

                    break;


                case "auth/wrong-password":

                    message =
                        "Incorrect email or password.";

                    break;


                case "auth/invalid-credential":

                    message =
                        "Incorrect email or password.";

                    break;


                case "auth/user-disabled":

                    message =
                        "This account has been suspended. Please contact Dreypella Support.";

                    break;


                case "auth/too-many-requests":

                    message =
                        "Too many login attempts. Please wait a while and try again.";

                    break;


                case "auth/network-request-failed":

                    message =
                        "Network connection failed. Check your internet connection.";

                    break;

            }


            if (
                error.message ===
                "USER_DOCUMENT_NOT_FOUND"
            ) {

                message =
                    "Your account exists, but your Dreypella profile is missing. Please contact support.";

            }


            if (
                error.message ===
                "UNKNOWN_USER_ROLE"
            ) {

                message =
                    "Your account role has not been configured correctly. Please contact Dreypella Support.";

            }


            showLoginMessage(
                message,
                "error"
            );

        }


        finally {

            loginButton.disabled =
                false;

            loginButton.textContent =
                "LOGIN";

        }

    }
);

// =====================================================
// EMAIL VERIFICATION RESEND
// =====================================================

let resendCooldownTimer = null;


function showVerifyPanel(email) {

    verifyText.textContent =
        "We will send the verification link to: " + email;

    verifyMessage.textContent = "";

    verifyMessage.className =
        "verify-message";

    resendButton.disabled = false;

    resendButton.textContent =
        "Resend verification email";

    verifyPanel.hidden = false;

}


function hideVerifyPanel() {

    verifyPanel.hidden = true;

    verifyMessage.textContent = "";

    verifyMessage.className =
        "verify-message";

    if (resendCooldownTimer) {

        clearInterval(resendCooldownTimer);

        resendCooldownTimer = null;

    }

    resendButton.disabled = false;

    resendButton.textContent =
        "Resend verification email";

}


function showVerifyMessage(
    message,
    type
) {

    verifyMessage.textContent = message;

    verifyMessage.className =
        "verify-message show " + type;

}


function startResendCooldown(seconds) {

    let remaining = seconds;

    resendButton.disabled = true;

    resendButton.textContent =
        "Resend in " + remaining + "s";

    if (resendCooldownTimer) {

        clearInterval(resendCooldownTimer);

    }

    resendCooldownTimer =
        setInterval(
            function() {

                remaining -= 1;

                if (remaining <= 0) {

                    clearInterval(resendCooldownTimer);

                    resendCooldownTimer = null;

                    resendButton.disabled = false;

                    resendButton.textContent =
                        "Resend verification email";

                } else {

                    resendButton.textContent =
                        "Resend in " + remaining + "s";

                }

            },
            1000
        );

}


resendButton.addEventListener(
    "click",
    async function() {

        const email =
            emailInput.value.trim();

        const password =
            passwordInput.value;


        if (!email) {

            showVerifyMessage(
                "Enter your email address above first.",
                "error"
            );

            return;

        }


        if (!password) {

            showVerifyMessage(
                "Enter your password above first. We need it to send a new link.",
                "error"
            );

            return;

        }


        resendButton.disabled = true;

        resendButton.textContent =
            "SENDING...";


        try {

            const credential =
                await dreypellaAuth
                    .signInWithEmailAndPassword(
                        email,
                        password
                    );

            const user =
                credential.user;

            await user.reload();


            if (user.emailVerified) {

                await dreypellaAuth.signOut();

                hideVerifyPanel();

                showLoginMessage(
                    "Your email is already verified. You can log in now.",
                    "success"
                );

                return;

            }


            await user.sendEmailVerification();

            await dreypellaAuth.signOut();


            showVerifyMessage(
                "A new verification email was sent to " + email + ". Check your inbox and spam folder. Open the link, then log in again.",
                "success"
            );

            startResendCooldown(60);

        }

        catch (error) {

            console.error(
                "Resend verification error:",
                error
            );


            let message =
                "Could not send the email. Please try again.";


            switch (error.code) {

                case "auth/too-many-requests":

                    message =
                        "Too many requests. Wait a minute and try again.";

                    break;

                case "auth/network-request-failed":

                    message =
                        "Network connection failed. Check your internet connection.";

                    break;

                case "auth/wrong-password":

                case "auth/invalid-credential":

                    message =
                        "Incorrect email or password.";

                    break;

                case "auth/user-not-found":

                    message =
                        "No Dreypella account was found with this email.";

                    break;

            }


            showVerifyMessage(
                message,
                "error"
            );

            resendButton.disabled = false;

            resendButton.textContent =
                "Resend verification email";

        }

    }
);


// =====================================================
// CHECK UNVERIFIED REDIRECT
// =====================================================

if (
    new URLSearchParams(
        window.location.search
    ).get("unverified") === "1"
) {

    showLoginMessage(
        "Your email is not verified yet. Log in below to get a new verification link.",
        "warning"
    );

}