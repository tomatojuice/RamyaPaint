const openEditor = require("./open-editor.cjs");
const { chromium } = require("@playwright/test"),
	assert = require("node:assert/strict"),
	fs = require("node:fs");
(async () => {
	const b = await chromium.launch({
		executablePath: process.env.CHROME,
		args: ["--no-sandbox", "--disable-gpu"],
	});
	try {
		const page = await b.newPage({
			viewport: { width: 390, height: 800 },
			locale: "ja-JP",
			hasTouch: true,
			isMobile: true,
		});
		page.setDefaultTimeout(6000);
		const errors = [];
		page.on("pageerror", (err) => errors.push(String(err)));
		const html = JSON.parse(
			fs
				.readFileSync("native/html.ts", "utf8")
				.replace(/^export default /, "")
				.trim()
				.replace(/;$/, ""),
		);
		await page.evaluate(() => {
			const c = document.createElement("canvas");
			c.width = c.height = 80;
			const ctx = c.getContext("2d");
			ctx.fillStyle = "red";
			ctx.fillRect(0, 0, 80, 80);
			const bytes = atob(c.toDataURL().split(",")[1]) + "\0".repeat(400000);
			let currentWork;
			window.calls = [];
			window.mode = "ok";
			window.ReactNativeWebView = {
				postMessage(msg) {
					const { action, id, key, data } = JSON.parse(msg);
					calls.push(action + ":" + key);
					let value = null,
						error = null;
					if (action === "put") currentWork = JSON.parse(data).doc.meta;
     if (action === "all") value = JSON.stringify(currentWork ? [currentWork] : []);
     if (action === "missing") value = "[]";
					if (action === "pickPhoto") {
						if (mode === "ok")
							value = JSON.stringify({ type: "image/png", size: bytes.length });
						if (mode === "deny") error = "cameraDenied";
					}
					if (action === "share") {
						const { offset, chunk, last } = JSON.parse(data);
						if (!offset) window.bundle = "";
						window.bundle += atob(chunk);
						if (last) window.done = true;
					}
					if (action === "open") {
						if (mode === "restore") value = String(window.bundle.length);
						else error = "作品ファイルを選んでください";
					}
					if (action === "read") {
						const { position, length } = JSON.parse(data);
						value = btoa(
							(key === "selected" ? window.bundle : bytes).slice(
								position,
								position + length,
							),
						);
					}
					if (id) setTimeout(() => window.reply(id, value, error), 1);
				},
			};
		}, null);
		await page.setContent(html);
		await page.waitForFunction(() =>
			calls.some((x) => x.startsWith("editorReady:")),
		);
		await openEditor(page);
		const count = () => page.locator("#rows .row").count(),
			start = await count();
		assert(start > 0);
		for (const [width, height, source] of [
			[390, 800, "cam"],
			[800, 390, "album"],
			[768, 1024, "files"],
			[1024, 768, "cam"],
			[1280, 800, "album"],
		]) {
			await page.setViewportSize({ width, height });
			await page.click("#photo");
			await page.click("#" + source);
			await page.waitForFunction(
				() =>
					calls.filter((x) => x === "releasePhoto:").length ===
					calls.filter((x) => x.startsWith("pickPhoto:")).length,
			);
			const picked = await page.evaluate(() =>
				calls.filter((x) => x.startsWith("pickPhoto:")),
			);
			assert.equal(picked.at(-1), "pickPhoto:" + source);
			assert.equal(await count(), start + 2 * picked.length);
			assert(
				await page.evaluate(
					() =>
						document.documentElement.scrollWidth <= innerWidth &&
						document.querySelector("#art").clientWidth > 0,
				),
			);
			console.log(width, height, source, "OK");
		}
		for (const mode of ["cancel", "deny"]) {
			await page.evaluate((m) => (window.mode = m), mode);
			await page.click("#photo");
			await page.click("#cam");
			if (mode === "deny")
				await page.waitForFunction(() =>
					document.querySelector("#msg").textContent.includes("カメラ"),
				);
			assert.equal(await count(), start + 10);
		}
		await page.click("#home");
		await page.click("#rpAll");
		await page.click("#open");
		await page.locator("dialog [role=alert]").waitFor();
		await page.click("#close");
		await openEditor(page);
		await page.click("#export");
		await page.click("#project");
		await page.waitForFunction(() => window.done);
		await page.evaluate(() => (window.mode = "restore"));
		await page.click("#home");
		await page.click("#rpAll");
		await page.click("#open");
		await page.waitForFunction(() => !document.querySelector("dialog").open);
		assert.equal(await count(), start + 10);
		console.log("rpaint export and restore OK");
		assert.deepEqual(errors, []);
		console.log("native bridge simulation passed");
	} finally {
		await b.close();
	}
})().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
