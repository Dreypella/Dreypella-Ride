/*
======================================================
DREYPELLA RIDE — GLOBAL AUTHENTICATION GUARD
======================================================
Only account access and essential information pages are public.
All service, shopping and account pages require a verified sign-in.
======================================================
*/
(function () {
    "use strict";

    const PUBLIC_PAGES = [
        "login.html",
        "register.html",
        "forgot-password.html",
        "contact.html",
        "privacy.html",
        "terms.html"
    ];

    const currentPage = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    if (PUBLIC_PAGES.includes(currentPage)) return;

    function redirectToLogin() {
        const returnUrl = window.location.pathname + window.location.search + window.location.hash;
        window.location.replace("login.html?returnUrl=" + encodeURIComponent(returnUrl));
    }

    function startAuthGuard() {
        if (typeof firebase === "undefined" || !firebase.auth) {
            console.error("Dreypella authentication could not be initialized.");
            redirectToLogin();
            return;
        }

        const auth = firebase.auth();
        auth.onAuthStateChanged(function (user) {
            if (!user) {
                redirectToLogin();
                return;
            }

            if (!user.emailVerified) {
                window.location.replace("login.html?unverified=1");
                auth.signOut().catch(function (error) {
                    console.error("Dreypella sign out error:", error);
                });
                return;
            }

            document.documentElement.classList.add("dreypella-authenticated");
            document.documentElement.classList.remove("dreypella-auth-pending");
        });
    }

    document.documentElement.classList.add("dreypella-auth-pending");
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", startAuthGuard, { once: true });
    } else {
        startAuthGuard();
    }
})();
