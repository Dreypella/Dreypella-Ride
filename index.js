/*
======================================================
DREYPELLA RIDE — PUBLIC PAGE SCRIPT
Used by the public pages: index.html, contact.html,
earn.html and jobs.html.
Handles: mobile menu, footer year, menu close on click.
======================================================
*/

(function () {
    "use strict";

    function setupMenu() {
        var toggle = document.getElementById("menuToggle");
        var nav = document.getElementById("mainNav");

        if (!toggle || !nav) {
            return;
        }

        toggle.addEventListener("click", function () {
            var isOpen = nav.classList.toggle("active");

            toggle.setAttribute(
                "aria-expanded",
                isOpen ? "true" : "false"
            );
        });

        nav.addEventListener("click", function (event) {
            if (event.target.tagName === "A") {
                nav.classList.remove("active");
                toggle.setAttribute("aria-expanded", "false");
            }
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") {
                nav.classList.remove("active");
                toggle.setAttribute("aria-expanded", "false");
            }
        });
    }

    function setupYear() {
        var yearEls = document.querySelectorAll("[data-year]");

        yearEls.forEach(function (el) {
            el.textContent = String(new Date().getFullYear());
        });
    }

    document.addEventListener("DOMContentLoaded", function () {
        setupMenu();
        setupYear();
    });
})();
