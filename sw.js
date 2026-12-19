const CACHE_NAME = "dreypella-ride-v2";

const CORE_ASSETS = [
    "./index.html",
    "./style.css",
    "./responsive.css",
    "./app-shell.css",
    "./app-shell.js",
    "./icon-192.png",
    "./icon-512.png",
    "./favicon.png",
    "./images/logo-mark.png"
];

self.addEventListener("install", function (event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function (cache) {
            return cache.addAll(CORE_ASSETS).catch(function () {
                return undefined;
            });
        }).then(function () {
            return self.skipWaiting();
        })
    );
});

self.addEventListener("activate", function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(
                keys.map(function (key) {
                    if (key !== CACHE_NAME) {
                        return caches.delete(key);
                    }
                    return undefined;
                })
            );
        }).then(function () {
            return self.clients.claim();
        })
    );
});

self.addEventListener("fetch", function (event) {
    const request = event.request;

    if (request.method !== "GET") {
        return;
    }

    const url = new URL(request.url);

    if (url.origin !== self.location.origin) {
        return;
    }

    event.respondWith(
        fetch(request).then(function (response) {
            if (response && response.ok) {
                const copy = response.clone();
                caches.open(CACHE_NAME).then(function (cache) {
                    cache.put(request, copy).catch(function () {});
                });
            }
            return response;
        }).catch(function () {
            return caches.match(request).then(function (cached) {
                if (cached) {
                    return cached;
                }
                if (request.mode === "navigate") {
                    return caches.match("./index.html");
                }
                return new Response("Offline", {
                    status: 503,
                    statusText: "Offline"
                });
            });
        })
    );
});
