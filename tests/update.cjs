const { chromium } = require("@playwright/test"),
	assert = require("node:assert/strict"),
	http = require("node:http"),
	fs = require("node:fs");
(async () => {
	let version = 1,
		broken = false;
	const server = http.createServer((req, res) => {
		const path = new URL(req.url, "http://localhost").pathname
			.slice(1)
			.replace(/^(?:([a-z]{2}(?:-[A-Z]{2})?\/))?$/, "$1index.html");
		if (
			!/^(?:[a-z]{2}(?:-[A-Z]{2})?\/)?[\w-]+\.[\w-]+$/.test(path) ||
			!fs.existsSync("dist/" + path)
		) {
			res.writeHead(404);
			res.end();
			return;
		}
		res.setHeader(
			"Content-Type",
			{
				webmanifest: "application/manifest+json",
				js: "application/javascript",
				css: "text/css",
				png: "image/png",
				html: "text/html; charset=utf-8",
			}[path.split(".").at(-1)],
		);
		if (path === "sw.js")
			return res.end(
				fs
					.readFileSync("dist/sw.js", "utf8")
					.replace(/[a-f0-9]{20}/, String(version).repeat(20)),
			);
		if (broken && path === "app.js") {
			res.writeHead(503);
			return res.end();
		}
		res.end(fs.readFileSync("dist/" + path));
	});
	await new Promise((r) => server.listen(0, "127.0.0.1", r));
	const url = "http://127.0.0.1:" + server.address().port + "/";
	const browser = await chromium.launch({
		executablePath: process.env.CHROME,
		args: ["--no-sandbox", "--disable-gpu"],
	});
	try {
		const ctx = await browser.newContext({
			locale: "ja-JP",
			viewport: { width: 375, height: 740 },
		});
		ctx.setDefaultTimeout(10000);
		ctx.on("page", (p) => p.on("pageerror", (e) => console.error(e)));
		let p = await ctx.newPage();
		await p.goto(url);
		const ready = async () => {
			await p.waitForSelector(".rpWork");
			await p.waitForFunction(() => !!navigator.serviceWorker.controller);
		};
		await ready();
		const works = () => p.locator(".rpWork").allTextContents();
		const before = await works();
		await p.evaluate(() => localStorage.setItem("sentinel", "keep"));
		const change = async () => {
			version++;
			await p.evaluate(async () => {
				await (await navigator.serviceWorker.ready).update();
			});
		};
		await change();
		await p.click("#rpLater");
		console.log("deferred");
		const second = await ctx.newPage();
		await second.goto(url);
		await p.bringToFront();
		await p.click("#rpSettings");
		await p.click("#rpRefresh");
		await p.click("#ok");
		await p.waitForSelector("dialog [role=alert]");
		assert.match(await p.textContent("dialog [role=alert]"), /ほかのタブ/);
		await second.close();
		const reload = async () => {
			await Promise.all([p.waitForEvent("load"), p.click("#ok")]);
			await ready();
			assert.deepEqual(await works(), before);
			assert.equal(
				await p.evaluate(() => localStorage.getItem("sentinel")),
				"keep",
			);
		};
		await reload();
		console.log("activated");
		broken = true;
		await p.click("#rpSettings");
		await p.click("#rpRefresh");
		await p.click("#ok");
		await p.waitForSelector("dialog [role=alert]");
		assert.equal(
			await p.evaluate(async () => (await caches.match("/app.js"))?.status),
			200,
		);
		broken = false;
		await reload();
		console.log("refreshed");
		await p.locator(".rpWork").first().click();
		await change();
		await p.waitForFunction(
			async () => !!(await navigator.serviceWorker.ready).waiting,
		);
		assert.equal(await p.locator("#rpLater:visible").count(), 0);
		await p.click("#home");
		await p.waitForSelector("#rpLater");
		await reload();
		await ctx.setOffline(true);
		await p.reload();
		await ready();
		assert.deepEqual(await works(), before);
		console.log("editing, update, storage and offline OK");
	} finally {
		await browser.close();
		server.close();
	}
})();
