/*
======================================================
DREYPELLA RIDE — PUBLIC PAGE SCRIPT
Handles mobile navigation, footer year and the
Firebase sign-in gate on the homepage.
======================================================
*/
(function () {
    "use strict";

    function setupMenu() {
        var toggle = document.getElementById("menuToggle");
        var nav = document.getElementById("mainNav");
        if (!toggle || !nav) return;

        function setOpen(open) {
            nav.classList.toggle("active", open);
            toggle.setAttribute("aria-expanded", open ? "true" : "false");
            toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
        }

        toggle.addEventListener("click", function (event) {
            event.preventDefault();
            setOpen(!nav.classList.contains("active"));
        });

        nav.addEventListener("click", function (event) {
            if (event.target.closest("a")) setOpen(false);
        });

        document.addEventListener("click", function (event) {
            if (!nav.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") {
                setOpen(false);
                toggle.focus();
            }
        });

        window.addEventListener("resize", function () {
            if (window.innerWidth > 800) setOpen(false);
        });
    }

    function setupYear() {
        document.querySelectorAll("[data-year]").forEach(function (el) {
            el.textContent = String(new Date().getFullYear());
        });
    }

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var script = document.createElement("script");
            script.src = src;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }

    function enforceHomepageSignIn() {
        if (typeof firebase !== "undefined" && firebase.auth) {
            loadScript("auth-guard.js").catch(function (error) {
                console.error("Unable to load authentication guard:", error);
                window.location.replace("login.html");
            });
            return;
        }

        loadScript("https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js")
            .then(function () {
                return loadScript("https://www.gstatic.com/firebasejs/10.12.5/firebase-auth-compat.js");
            })
            .then(function () {
                return loadScript("firebase-config.js");
            })
            .then(function () {
                return loadScript("auth-guard.js");
            })
            .catch(function (error) {
                console.error("Unable to initialize Dreypella authentication:", error);
                window.location.replace("login.html");
            });
    }

    function initialize() {
        setupMenu();
        setupYear();
        enforceHomepageSignIn();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize, { once: true });
    } else {
        initialize();
    }
})();
