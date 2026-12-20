(function () {
    "use strict";

    var PAGE = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();

    var CUSTOMER_PAGES = [
        "checkout.html",
        "customer-cart.html",
        "customer-checkout.html",
        "customer-dashboard.html",
        "customer-delivery-tracking.html",
        "customer-orders.html",
        "customer-wallet.html",
        "delivery-checkout.html",
        "delivery-confirmation.html",
        "delivery-payment-success.html",
        "delivery-tracking.html",
        "delivery.html",
        "history.html",
        "marketplace.html",
        "notifications.html",
        "payment-success.html",
        "profile.html",
        "receiver-payment-success.html",
        "receiver-payment.html",
        "ride-payment-success.html",
        "ride-reservation-success.html",
        "ride.html",
        "support.html",
        "tracking.html",
        "wallet-funding-success.html",
        "wallet-payment.html"
    ];

    var THEME_KEY = "dreypella-theme";
    var ONBOARDING_KEY = "dreypella-onboarded";
    var WHATSAPP_URL = "https://wa.me/2349039029914?text=" + encodeURIComponent("Hello Dreypella Ride, I need help with my account.");

    var ICONS = {
        sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
        moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
        bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
        whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20zm4.4-5.9c-.2-.1-1.4-.7-1.6-.8s-.4-.1-.5.1-.6.8-.8 1-.3.2-.5.1a6.5 6.5 0 0 1-3.2-2.8c-.2-.4.2-.4.6-1.2.1-.2 0-.3 0-.4s-.5-1.3-.7-1.8-.4-.4-.5-.4h-.5a1 1 0 0 0-.7.3A2.9 2.9 0 0 0 7 9.5a5 5 0 0 0 1.1 2.7 11.5 11.5 0 0 0 4.4 3.9c.6.3 1.1.4 1.5.5a3.6 3.6 0 0 0 1.7.1 2.8 2.8 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.2-.2-.4-.3z"/></svg>',
        home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/></svg>',
        ride: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 16V7h11l3 4h4v5h-2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M9 17h6M3 11h14"/></svg>',
        send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 3 3l4 18 5-6 4 4 5-11z"/><path d="m12 15 9-7"/></svg>',
        orders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2z"/><path d="M9 7h6M9 11h6M9 15h3"/></svg>',
        wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h12v4"/><path d="M3 6v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9H5a2 2 0 0 1-2-3z"/><circle cx="16" cy="14" r="1"/></svg>'
    };

    var isCustomer = CUSTOMER_PAGES.indexOf(PAGE) !== -1;

    function el(tag, className, html) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (html !== undefined) {
            node.innerHTML = html;
        }
        return node;
    }

    // =====================================================
    // THEME TOGGLE
    // =====================================================

    function currentTheme() {
        return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    }

    function applyTheme(theme) {
        if (theme === "dark") {
            document.documentElement.setAttribute("data-theme", "dark");
        } else {
            document.documentElement.removeAttribute("data-theme");
        }
        try {
            localStorage.setItem(THEME_KEY, theme);
        } catch (error) {}
        var button = document.getElementById("appThemeToggle");
        if (button) {
            button.innerHTML = theme === "dark" ? ICONS.sun : ICONS.moon;
            button.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
            button.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
        }
    }

    // =====================================================
    // FLOATING CONTROLS
    // =====================================================

    function buildFabStack() {
        if (document.getElementById("appFabStack")) {
            return;
        }

        var stack = el("div", "app-fab-stack");
        stack.id = "appFabStack";

        var themeBtn = el("button", "app-fab", ICONS.moon);
        themeBtn.type = "button";
        themeBtn.id = "appThemeToggle";
        themeBtn.addEventListener("click", function () {
            applyTheme(currentTheme() === "dark" ? "light" : "dark");
        });
        stack.appendChild(themeBtn);

        if (isCustomer) {
            var bell = el("a", "app-fab", ICONS.bell);
            bell.href = "notifications.html";
            bell.setAttribute("aria-label", "Notifications");
            var badge = el("span", "app-fab-badge", "0");
            badge.id = "appBellBadge";
            badge.hidden = true;
            bell.appendChild(badge);
            stack.appendChild(bell);

            var wa = el("a", "app-fab app-fab-wa", ICONS.whatsapp);
            wa.href = WHATSAPP_URL;
            wa.target = "_blank";
            wa.rel = "noopener";
            wa.setAttribute("aria-label", "Chat with support on WhatsApp");
            stack.appendChild(wa);
        }

        document.body.appendChild(stack);
        applyTheme(currentTheme());
    }

    // =====================================================
    // NOTIFICATION BADGE
    // =====================================================

    function startNotificationBadge() {
        var badge = document.getElementById("appBellBadge");
        if (!badge || typeof firebase === "undefined" || !firebase.auth || !firebase.firestore) {
            return;
        }

        try {
            var auth = firebase.auth();
            var db = firebase.firestore();

            auth.onAuthStateChanged(function (user) {
                if (!user) {
                    badge.hidden = true;
                    return;
                }

                db.collection("notifications")
                    .where("userId", "==", user.uid)
                    .onSnapshot(function (snapshot) {
                        var unread = 0;
                        snapshot.forEach(function (doc) {
                            if (!doc.data().read) {
                                unread += 1;
                            }
                        });
                        if (unread > 0) {
                            badge.textContent = unread > 9 ? "9+" : String(unread);
                            badge.hidden = false;
                        } else {
                            badge.hidden = true;
                        }
                    }, function () {
                        badge.hidden = true;
                    });
            });
        } catch (error) {
            badge.hidden = true;
        }
    }

    // =====================================================
    // BOTTOM NAVIGATION
    // =====================================================

    var NAV_ITEMS = [
        { key: "home", href: "customer-dashboard.html", iconKey: "home", label: "Home" },
        { key: "ride", href: "ride.html", iconKey: "ride", label: "Ride" },
        { key: "send", href: "delivery.html", iconKey: "send", label: "Send" },
        { key: "orders", href: "customer-orders.html", iconKey: "orders", label: "Orders" },
        { key: "wallet", href: "customer-wallet.html", iconKey: "wallet", label: "Wallet" }
    ];

    var ACTIVE_MAP = {
        "customer-dashboard.html": "home",
        "ride.html": "ride",
        "ride-reservation-success.html": "ride",
        "ride-payment-success.html": "ride",
        "delivery.html": "send",
        "delivery-checkout.html": "send",
        "delivery-confirmation.html": "send",
        "delivery-tracking.html": "send",
        "delivery-payment-success.html": "send",
        "customer-delivery-tracking.html": "send",
        "tracking.html": "send",
        "customer-orders.html": "orders",
        "marketplace.html": "orders",
        "customer-cart.html": "orders",
        "checkout.html": "orders",
        "customer-checkout.html": "orders",
        "customer-wallet.html": "wallet",
        "wallet-payment.html": "wallet",
        "wallet-funding-success.html": "wallet"
    };

    function buildBottomNav() {
        if (!isCustomer || document.getElementById("appBottomNav")) {
            return;
        }

        var nav = el("nav", "app-bottom-nav");
        nav.id = "appBottomNav";
        nav.setAttribute("aria-label", "Main navigation");

        var activeKey = ACTIVE_MAP[PAGE] || "";

        NAV_ITEMS.forEach(function (item) {
            var link = el("a", item.key === activeKey ? "active" : "");
            link.href = item.href;
            if (item.key === activeKey) {
                link.setAttribute("aria-current", "page");
            }
            link.innerHTML = '<span class="app-nav-icon">' + ICONS[item.iconKey] + "</span><span>" + item.label + "</span>";
            nav.appendChild(link);
        });

        document.body.appendChild(nav);
        document.body.classList.add("app-has-bottom-nav");
    }

    // =====================================================
    // ONBOARDING
    // =====================================================

    var ONBOARDING_STEPS = [
        {
            icon: "🚐",
            title: "Book available rides",
            text: "Find a trip, pick your seats and submit a request. Your fare shows before you confirm."
        },
        {
            icon: "📦",
            title: "Send packages",
            text: "Create a delivery, pay from your wallet and track the rider as your package moves."
        },
        {
            icon: "🛍",
            title: "Shop and earn",
            text: "Buy from the marketplace, top up your wallet and earn as a student partner."
        }
    ];

    function startOnboarding() {
        if (PAGE !== "customer-dashboard.html") {
            return;
        }
        try {
            if (localStorage.getItem(ONBOARDING_KEY) === "1") {
                return;
            }
        } catch (error) {
            return;
        }

        var index = 0;
        var overlay = el("div", "app-onboarding");
        overlay.id = "appOnboarding";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");

        var box = el("div", "app-onboarding-box");
        overlay.appendChild(box);
        document.body.appendChild(overlay);

        function finish() {
            try {
                localStorage.setItem(ONBOARDING_KEY, "1");
            } catch (error) {}
            overlay.remove();
        }

        function render() {
            var step = ONBOARDING_STEPS[index];
            box.innerHTML = "";

            var counter = el("div", "app-onboarding-step");
            counter.textContent = "STEP " + (index + 1) + " OF " + ONBOARDING_STEPS.length;
            box.appendChild(counter);

            var icon = el("div", "app-onboarding-icon");
            icon.textContent = step.icon;
            box.appendChild(icon);

            var title = el("h2");
            title.textContent = step.title;
            box.appendChild(title);

            var text = el("p");
            text.textContent = step.text;
            box.appendChild(text);

            var actions = el("div", "app-onboarding-actions");
            var skip = el("button", "app-onboarding-skip");
            skip.type = "button";
            skip.textContent = "Skip";
            skip.addEventListener("click", finish);

            var next = el("button", "app-onboarding-next");
            next.type = "button";
            next.textContent = index === ONBOARDING_STEPS.length - 1 ? "GOT IT" : "NEXT";
            next.addEventListener("click", function () {
                if (index === ONBOARDING_STEPS.length - 1) {
                    finish();
                } else {
                    index += 1;
                    render();
                }
            });

            actions.appendChild(skip);
            actions.appendChild(next);
            box.appendChild(actions);

            var dots = el("div", "app-onboarding-dots");
            ONBOARDING_STEPS.forEach(function (item, i) {
                var dot = el("span", i === index ? "active" : "");
                dots.appendChild(dot);
            });
            box.appendChild(dots);
        }

        render();
    }

    // =====================================================
    // ANIMATIONS AND 3D TILT
    // =====================================================

    function prefersReducedMotion() {
        return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    function startReveal() {
        if (prefersReducedMotion()) {
            return;
        }

        var selectors = [
            ".hero-content",
            ".hero-card",
            ".service-card",
            ".step",
            ".faq-item",
            ".card",
            ".action-card",
            ".stat-card",
            ".balance-card",
            ".wallet-status-card",
            ".transactions-card",
            ".wallet-info",
            ".welcome-card",
            ".orders-card",
            ".order-card",
            ".service-card",
            ".quick-services .service-card",
            ".section > .section-heading"
        ];

        var nodes = [];
        selectors.forEach(function (selector) {
            Array.prototype.forEach.call(document.querySelectorAll(selector), function (node) {
                if (nodes.indexOf(node) === -1) {
                    nodes.push(node);
                }
            });
        });
        nodes = nodes.slice(0, 80);
        if (!nodes.length) {
            return;
        }

        nodes.forEach(function (node, index) {
            node.classList.add("app-reveal");
            node.style.transitionDelay = Math.min(index * 35, 280) + "ms";
        });

        if (!("IntersectionObserver" in window)) {
            nodes.forEach(function (node) {
                node.classList.add("app-visible");
            });
            return;
        }

        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add("app-visible");
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08, rootMargin: "0px 0px -30px 0px" });

        nodes.forEach(function (node) {
            observer.observe(node);
        });
    }

    function startTilt() {
        if (prefersReducedMotion()) {
            return;
        }
        if (!window.matchMedia || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
            return;
        }

        var tiltNodes = document.querySelectorAll(".service-card, .action-card, .hero-card, .stat-card, .balance-card");
        Array.prototype.forEach.call(tiltNodes, function (node) {
            node.classList.add("app-tilt");
            node.addEventListener("pointermove", function (event) {
                var rect = node.getBoundingClientRect();
                var px = (event.clientX - rect.left) / rect.width - 0.5;
                var py = (event.clientY - rect.top) / rect.height - 0.5;
                var rotateX = (-py * 8).toFixed(2);
                var rotateY = (px * 10).toFixed(2);
                node.style.transform = "perspective(900px) rotateX(" + rotateX + "deg) rotateY(" + rotateY + "deg) translateY(-4px)";
            });
            node.addEventListener("pointerleave", function () {
                node.style.transform = "";
            });
        });
    }

    // =====================================================
    // SERVICE WORKER
    // =====================================================

    function registerServiceWorker() {
        if ("serviceWorker" in navigator) {
            window.addEventListener("load", function () {
                navigator.serviceWorker.register("/sw.js").catch(function () {});
            });
        }
    }

    // =====================================================
    // VENDOR WALLET NAVIGATION
    // =====================================================

    function bindVendorWalletMenu() {
        var button = document.getElementById("walletMenuButton");
        var sidebar = document.querySelector(".sidebar");
        if (!button || !sidebar || button.dataset.menuBound === "true") {
            return;
        }
        button.dataset.menuBound = "true";
        button.addEventListener("click", function () {
            var expanded = button.getAttribute("aria-expanded") === "true";
            button.setAttribute("aria-expanded", expanded ? "false" : "true");
            sidebar.classList.toggle("mobile-open", !expanded);
            button.textContent = expanded ? "☰ Menu" : "✕ Close menu";
        });
    }

    // =====================================================
    // BOOT
    // =====================================================

    function boot() {
        buildFabStack();
        bindVendorWalletMenu();
        buildBottomNav();
        startNotificationBadge();
        startOnboarding();
        startReveal();
        startTilt();
        registerServiceWorker();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
