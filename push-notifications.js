"use strict";

(function () {
    const button = document.getElementById("enablePushNotifications");
    const status = document.getElementById("pushNotificationStatus");
    if (!button || !status) return;

    const showStatus = (message, isError = false) => {
        status.textContent = message;
        status.style.color = isError ? "#b42318" : "#087443";
    };

    const supported = async () => {
        if (!("serviceWorker" in navigator) || !("Notification" in window) ||
            typeof firebase.messaging !== "function") return false;
        try {
            return await firebase.messaging.isSupported();
        } catch (_) {
            return false;
        }
    };

    button.addEventListener("click", async () => {
        button.disabled = true;
        button.textContent = "ENABLING...";
        try {
            if (!(await supported())) {
                throw new Error("Push notifications are not supported by this browser or device.");
            }
            if (!firebase.auth().currentUser) {
                throw new Error("Please sign in before enabling push notifications.");
            }
            const permission = await Notification.requestPermission();
            if (permission !== "granted") {
                throw new Error(permission === "denied"
                    ? "Notification permission is blocked in your browser settings."
                    : "Notification permission was not granted.");
            }

            const registration = await navigator.serviceWorker.register("./firebase-messaging-sw.js");
            const messaging = firebase.messaging();
            const token = await messaging.getToken({ serviceWorkerRegistration: registration });
            if (!token) throw new Error("Firebase did not return a push token. Check Web Push certificates in Firebase Console.");

            await firebase.functions().httpsCallable("registerPushToken")({
                token,
                platform: "web"
            });
            showStatus("Push notifications are enabled on this device.");
            button.textContent = "PUSH ENABLED";

            messaging.onMessage(payload => {
                const title = payload.notification?.title || payload.data?.title || "Dreypella Ride";
                const body = payload.notification?.body || payload.data?.body || "You have a new update.";
                const card = document.createElement("article");
                card.className = "card";
                const heading = document.createElement("div");
                heading.className = "notification-title";
                heading.textContent = title;
                const message = document.createElement("div");
                message.className = "notification-text";
                message.textContent = body;
                card.append(heading, message);
                notificationsList.prepend(card);
            });
        } catch (error) {
            console.error("Push notification setup error:", error);
            showStatus(error.message || "Unable to enable push notifications.", true);
            button.textContent = "ENABLE PUSH";
            button.disabled = false;
        }
    });
})();
