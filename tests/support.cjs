const openEditor = require("./open-editor.cjs");
const { chromium } = require("@playwright/test");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
	const browser = await chromium.launch({
		executablePath: process.env.CHROME,
		args: ["--no-sandbox", "--disable-gpu"],
	});
	try {
		const p = await browser.newPage({ locale: "ja-JP", hasTouch: true });
		p.setDefaultTimeout(5000);
		await p.goto(pathToFileURL("standalone/RamyaPaint.html").href);
		await openEditor(p);
		await p.waitForSelector("#title b");
		await p.evaluate(() => {
			document.querySelector("#cloud").hidden = false;
			document.querySelector("#title b").textContent = "新しい作品";
		});
		for (const width of [320, 360, 390, 412, 480]) {
			await p.setViewportSize({ width, height: 800 });
			const sizes = await p.evaluate(() =>
				["header", "#title b", "nav"].map((s) => {
					const el = document.querySelector(s);
					return [el.clientWidth, el.scrollWidth];
				}),
			);
			console.log(width, sizes);
			assert(sizes[0][1] <= width && sizes[2][1] <= width);
		}
		await p.click("#help");
		const links = p.locator("dialog .paintSupport a");
		assert.equal(await links.count(), 3);
		await p.evaluate(() => {
			window.calls = [];
			window.ReactNativeWebView = {
				postMessage: (m) => window.calls.push(JSON.parse(m)),
			};
		});
		for (const [i, key] of [
			"TERMS.html",
			"PRIVACY_POLICY.html",
			"delete-account.html",
		].entries()) {
			assert.equal(
				await links.nth(i).getAttribute("href"),
				"https://tomatojuice.github.io/RamyaPaint/" + key,
			);
			await links.nth(i).click();
			assert.deepEqual(await p.evaluate(() => window.calls.pop()), {
				action: "support",
				key,
			});
		}
		await p.setViewportSize({ width: 320, height: 680 });
		for (const file of ["index", "TERMS", "PRIVACY_POLICY", "delete-account"]) {
			await p.goto(pathToFileURL("docs/" + file + ".html").href);
			assert(
				await p.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
		}
		const mails = await p
			.locator('a[href^="mailto:"]')
			.evaluateAll((a) => a.map((x) => x.href));
		assert.equal(mails.length, 2);
		for (const m of mails) {
			assert.equal(new URL(m).pathname, "ratolab@proton.me");
			assert(new URL(m).searchParams.get("subject").includes("削除"));
		}
		for (const base of ["TERMS", "PRIVACY_POLICY", "delete-account"]) {
			await p.goto(pathToFileURL("docs/" + base + ".html").href);
			for (const lang of ["en", "ja"]) {
				await p.locator('nav.langs a[lang="' + lang + '"]').click();
				assert.equal(await p.getAttribute("html", "lang"), lang);
				const suffix = lang === "ja" ? ".html" : "_en.html";
				assert(p.url().endsWith("/" + base + suffix));
				assert(
					await p.evaluate(
						() => document.documentElement.scrollWidth <= innerWidth,
					),
				);
				for (const other of ["TERMS", "PRIVACY_POLICY", "delete-account"]) {
					if (other !== base)
						assert.equal(
							await p
								.locator('nav.related a[href="' + other + suffix + '"]')
								.count(),
							1,
						);
				}
				if (base === "delete-account") {
					const drafts = await p
						.locator("a.action")
						.evaluateAll((a) =>
							a.map((x) => new URL(x.href).searchParams.get("body")),
						);
					assert(
						drafts.length === 2 &&
							drafts.every(Boolean) &&
							drafts[0] !== drafts[1],
					);
				}
			}
		}
		console.log("Support links OK");
	} finally {
		await browser.close();
	}
})();
