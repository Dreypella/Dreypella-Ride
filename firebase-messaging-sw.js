/* Firebase Cloud Messaging service worker for Dreypella Ride. */
importScripts("https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js");

firebase.initializeApp({
    apiKey: "AIzaSyD69oJCXOSKzFGQoaVZ9AvOskfQ3qk-Xw0",
    authDomain: "dreypella-ride-4.firebaseapp.com",
    projectId: "dreypella-ride-4",
    storageBucket: "dreypella-ride-4.firebasestorage.app",
    messagingSenderId: "995249347781",
    appId: "1:995249347781:web:7db42289920840c98424ac"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage(payload => {
    const title = payload.notification?.title || payload.data?.title || "Dreypella Ride";
    const options = {
        body: payload.notification?.body || payload.data?.body || "You have a new update.",
        icon: new URL("./icon-192.png", self.registration.scope).href,
        badge: new URL("./favicon.png", self.registration.scope).href,
        data: { url: payload.data?.url || "./notifications.html" },
        tag: payload.data?.notificationId || "dreypella-update",
        renotify: false
    };
    return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", event => {
    event.notification.close();
    const target = new URL(event.notification.data?.url || "./notifications.html", self.registration.scope).href;
    event.waitUntil((async () => {
        const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const client of windows) {
            if (client.url.startsWith(self.location.origin) && "focus" in client) {
                await client.focus();
                if ("navigate" in client) await client.navigate(target);
                return;
            }
        }
        await clients.openWindow(target);
    })());
});
