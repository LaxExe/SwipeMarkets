const SHELL_CACHE = "sm-shell-v1";
const API_CACHE = "sm-api-v1";
const MAX_API_ENTRIES = 20;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(["/", "/explore", "/news", "/sports", "/profile", "/icon.svg"]))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== API_CACHE)
          .map((k) => caches.delete(k)),
      ),
    ),
  );
  self.clients.claim();
});

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    await Promise.all(keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k)));
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/feed") || url.pathname.startsWith("/api/events/")) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res.ok) {
              cache.put(req, res.clone());
              void trimCache(API_CACHE, MAX_API_ENTRIES);
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          void networkPromise;
          return cached;
        }
        const live = await networkPromise;
        return live ?? new Response(JSON.stringify({ error: { code: "offline", message: "Offline" } }), { status: 503 });
      }),
    );
  }
});
