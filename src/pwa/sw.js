// Cache only the public application shell. Private documents live in IndexedDB.
const scope = self.registration.scope;
const prefix = "ramyapaint-shell:" + scope + "|";
const name = prefix + "__VERSION__";
const urls = __FILES__.map((file) => new URL(file, scope).href);
function shellRequests() {
	return urls.map(
		(url) =>
			new Request(url, {
				cache: "reload",
				credentials: "omit",
				redirect: "error",
			}),
	);
}
self.addEventListener("install", (event) =>
	event.waitUntil(
		caches.open(name).then((cache) => cache.addAll(shellRequests())),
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
	const target = url.href.replace(/\/index\.html$/, "/");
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

// Only switch a single, consenting client. Other tabs may still be editing.
self.addEventListener("message", (event) => {
	const reply = event.ports[0];
	if (!reply || !["rp-activate", "rp-refresh"].includes(event.data)) return;
	event.waitUntil(
		(async () => {
			const tabs = await self.clients.matchAll({
				type: "window",
				includeUncontrolled: true,
			});
			if (
				tabs.some(
					(tab) => tab.id !== event.source.id && tab.url.startsWith(scope),
				)
			)
				return "tabs";
			if (event.data === "rp-activate") {
				await self.skipWaiting();
			} else {
				// A failed batch leaves the working offline copy intact.
				const response = await fetch(new URL("sw.js", scope), {
					cache: "no-store",
					redirect: "error",
				});
				if (
					!response.ok ||
					!(await response.text()).includes(name.slice(prefix.length))
				)
					return "failed";
				const cache = await caches.open(name);
				await cache.addAll(shellRequests());
			}
			return "ok";
		})().then(
			(result) => reply.postMessage(result),
			() => reply.postMessage("failed"),
		),
	);
});
