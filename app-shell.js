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
    var WHATSAPP_URL = "https://wa.me/2347039172886?text=" + encodeURIComponent("Hello Dreypella Ride, I need help with my account.");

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
            button.textContent = theme === "dark" ? "☀️" : "🌙";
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

        var themeBtn = el("button", "app-fab", "🌙");
        themeBtn.type = "button";
        themeBtn.id = "appThemeToggle";
        themeBtn.addEventListener("click", function () {
            applyTheme(currentTheme() === "dark" ? "light" : "dark");
        });
        stack.appendChild(themeBtn);

        if (isCustomer) {
            var bell = el("a", "app-fab", "🔔");
            bell.href = "notifications.html";
            bell.setAttribute("aria-label", "Notifications");
            var badge = el("span", "app-fab-badge", "0");
            badge.id = "appBellBadge";
            badge.hidden = true;
            bell.appendChild(badge);
            stack.appendChild(bell);

            var wa = el("a", "app-fab app-fab-wa", "💬");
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
        { key: "home", href: "customer-dashboard.html", icon: "🏠", label: "Home" },
        { key: "ride", href: "ride.html", icon: "🚐", label: "Ride" },
        { key: "send", href: "delivery.html", icon: "📦", label: "Send" },
        { key: "orders", href: "customer-orders.html", icon: "🧾", label: "Orders" },
        { key: "wallet", href: "customer-wallet.html", icon: "👛", label: "Wallet" }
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
            link.innerHTML = '<span class="app-nav-icon">' + item.icon + "</span><span>" + item.label + "</span>";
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
            title: "Book campus rides",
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
    // BOOT
    // =====================================================

    function boot() {
        buildFabStack();
        buildBottomNav();
        startNotificationBadge();
        startOnboarding();
        registerServiceWorker();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
