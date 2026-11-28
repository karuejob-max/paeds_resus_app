// v2: the previous worker cached every /api/ GET response (profile, licence,
// enrolments...) in Cache Storage and replayed it offline, which kept one
// person's data on a shared device after sign-out. Bumping the name makes the
// activate step below delete that old cache on every returning device.
const CACHE_NAME = "paeds-resus-v2";
const STATIC_ASSETS = ["/", "/index.html", "/manifest.json", "/favicon.png"];

// Only calculators that take no personal data may be served from cache offline.
const CACHEABLE_API_PREFIXES = [
  "/api/trpc/drugCalculations",
  "/api/trpc/weightEstimation",
];

// Hashed build output, e.g. /assets/index-AbCd1234.js. Safe to keep forever.
const HASHED_ASSET = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(js|css|woff2?)$/;

// Install event
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
  );
  self.skipWaiting();
});

// Activate event: drop older Paeds Resus caches, including the old API cache.
// Other workers (e.g. the ResusGPS offline worker) keep their own caches.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith("paeds-resus-") && name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

function networkFirst(request) {
  return fetch(request)
    .then((response) => {
      if (response.status === 200) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    })
    .catch(() => caches.match(request).then((hit) => hit || Promise.reject(new Error("offline"))));
}

// Fetch event
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // API traffic goes straight to the network and is never stored, except the
  // non-personal calculators above.
  if (url.pathname.startsWith("/api/")) {
    if (CACHEABLE_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      event.respondWith(networkFirst(request));
    }
    return;
  }

  // Fingerprinted bundles never change, so serve them from cache first.
  if (HASHED_ASSET.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.status === 200) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  // Page loads: always try the network so a new deploy is picked up at once,
  // and fall back to the cached app shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match(request).then((hit) => hit || caches.match("/index.html") || caches.match("/"))
      )
    );
  }
  // Everything else is left to the browser.
});

// Handle messages from clients
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// Background sync
self.addEventListener("sync", (event) => {
  if (event.tag === "sync-enrollments") {
    event.waitUntil(syncEnrollments());
  } else if (event.tag === "sync-progress") {
    event.waitUntil(syncProgress());
  }
});

async function syncEnrollments() {
  try {
    const response = await fetch("/api/trpc/enrollments.sync", {
      method: "POST",
    });
    return response.json();
  } catch (error) {
    console.error("Sync enrollments failed:", error);
    throw error;
  }
}

async function syncProgress() {
  try {
    const response = await fetch("/api/trpc/progress.sync", {
      method: "POST",
    });
    return response.json();
  } catch (error) {
    console.error("Sync progress failed:", error);
    throw error;
  }
}

// Push notifications
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};

  const options = {
    body: data.body || "New notification from Paeds Resus",
    icon: "/favicon.png",
    badge: "/favicon.png",
    tag: data.tag || "paeds-resus-notification",
    requireInteraction: data.requireInteraction || false,
    actions: [
      {
        action: "open",
        title: "Open",
      },
      {
        action: "close",
        title: "Close",
      },
    ],
  };

  event.waitUntil(self.registration.showNotification(data.title || "Paeds Resus", options));
});

// Notification click
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  if (event.action === "close") {
    return;
  }

  event.waitUntil(
    clients.matchAll({ type: "window" }).then((clientList) => {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client.url === "/" && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow("/");
      }
    })
  );
});
