// Aldgate service worker.
// 1. Offline shell: pages you opened before still open without signal, and any
//    other page shows /offline instead of the browser's error.
// 2. Push: shows the alerts the coordinator sends (time to pay, pot ready,
//    paid out, refunded, reminders) and opens the circle when tapped.
// Money never goes through here. API calls are never cached.

const VERSION = "aldgate-v1";
const SHELL = ["/offline", "/pwa/icon-192.png", "/pwa/badge-96.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages: network first, keep a copy, fall back to the copy, then /offline.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match("/offline")) || Response.error()),
    );
    return;
  }

  // Build assets are content hashed, so a cached copy is always right.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/pwa/") || url.pathname.startsWith("/brand/")) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })),
    );
  }
});

self.addEventListener("push", (e) => {
  let n = {};
  try { n = e.data ? e.data.json() : {}; } catch { n = {}; }
  const en = (self.navigator.language || "id").toLowerCase().startsWith("en");
  const pick = (t, d) => (t && typeof t === "object" ? (en ? t.en : t.id) : t) || d;
  e.waitUntil(
    self.registration.showNotification(pick(n.title, "Aldgate"), {
      body: pick(n.body, ""),
      icon: "/pwa/icon-192.png",
      badge: "/pwa/badge-96.png",
      tag: n.tag || "aldgate",
      renotify: true,
      data: { url: n.url || "/saya" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || "/saya", self.location.origin);
  // Open on this site even if the coordinator linked the production domain.
  const path = target.pathname + target.search;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).pathname === target.pathname && "focus" in c) return c.focus();
      }
      return self.clients.openWindow(path);
    }),
  );
});
