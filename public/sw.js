/* PropertyHub service worker.
 * PRIVACY: authenticated pages, API responses and downloads are NEVER cached — only build assets and the offline page.
 * Navigation is network-first; when offline the user sees /offline.html instead of stale (possibly someone else's) data. */
const STATIC = "ph-static-v2";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(STATIC).then((c) => c.addAll(["/offline.html", "/icons/icon-192.png"])).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== STATIC).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") { e.respondWith(fetch(req).catch(async () => (await caches.match("/offline.html")) ?? new Response("<h1>Offline</h1><p>Please check your connection and reload.</p>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }))); return; }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    e.respondWith(caches.open(STATIC).then(async (c) => { const hit = await c.match(req); if (hit) return hit; const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; }));
  }
});
