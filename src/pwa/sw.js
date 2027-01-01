// Cache only the public application shell. Private documents live in IndexedDB.
const scope = self.registration.scope;
const prefix = "ramyapaint-shell:" + scope + "|";
const name = prefix + "__VERSION__";
const urls = __FILES__.map((file) => new URL(file, scope).href);
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name);
      await cache.addAll(
        urls.map(
          (url) =>
            new Request(url, {
              cache: "reload",
              credentials: "omit",
              redirect: "error",
            }),
        ),
      );
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== name) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("authorization")) return;
  const url = new URL(req.url);
  if (req.mode === "navigate") url.search = "";
  const target = url.href === scope ? urls[0] : url.href;
  if (!urls.includes(target)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(name);
      const found = await cache.match(target);
      if (found) return found;
      const res = await fetch(req);
      if (
        res.ok &&
        !res.redirected &&
        !/no-store|private/i.test(res.headers.get("cache-control") || "")
      )
        await cache.put(target, res.clone());
      return res;
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data !== "check" || !event.ports[0]) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name);
      const files = await Promise.all(urls.map((url) => cache.match(url)));
      event.ports[0].postMessage(files.every(Boolean));
    })(),
  );
});
