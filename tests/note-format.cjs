const openEditor = require("./open-editor.cjs");
const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");

(async () => {
	const browser = await chromium.launch({
		executablePath: process.env.CHROME,
		args: ["--no-sandbox", "--disable-gpu"],
	});
	try {
		for (const width of [1435, 375]) {
			const p = await browser.newPage({
				viewport: { width, height: 850 },
				locale: "ja-JP",
			});
			p.setDefaultTimeout(5000);
			await p.goto(pathToFileURL("standalone/RamyaPaint.html").href);
			await openEditor(p);
			await p.click("#notes");
			const editor = p.locator(".tiptap");
			await editor.fill("これもテストよ");
			async function select(start, end) {
				await editor.evaluate(
					(el, [start, end]) => {
						el.focus();
						const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
						const points = [];
						for (let t = walk.nextNode(); t; t = walk.nextNode()) {
							for (let i = 0; i < t.length; i++) points.push([t, i]);
						}
						const [last, i] = points[end - 1];
						getSelection().setBaseAndExtent(...points[start], last, i + 1);
					},
					[start, end],
				);
				await p.waitForTimeout(80);
			}
			async function check() {
				const details = await editor.evaluate((el) => {
					const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
					const tops = [];
					for (let t = walk.nextNode(); t; t = walk.nextNode()) {
						for (let i = 0; i < t.length; i++) {
							const range = document.createRange();
							range.setStart(t, i);
							range.setEnd(t, i + 1);
							tops.push(range.getBoundingClientRect().top);
						}
					}
					const b = getComputedStyle(el.querySelector("strong"));
					const em = el.querySelector("em");
					return {
						text: el.textContent,
						bold: el.querySelector("strong").textContent,
						display: b.display,
						size: b.fontSize,
						body: getComputedStyle(el).fontSize,
						italic: em && getComputedStyle(em).fontStyle,
						bg: em && getComputedStyle(em).backgroundColor,
						spread: Math.max(...tops) - Math.min(...tops),
					};
				});
				console.log(width, details);
				assert.equal(details.text, "これもテストよ");
				assert.equal(details.bold, "テスト");
				assert.equal(details.display, "inline");
				assert.equal(details.size, details.body);
				assert.equal(details.body, "16px");
				assert.ok(details.spread < 5);
				if (details.italic) {
					assert.equal(details.italic, "italic");
					assert.equal(details.bg, "rgba(0, 0, 0, 0)");
				}
			}
			await select(3, 6);
			await p.click("#fmt0");
			await check();
			await select(0, 7);
			await p.click("#fmt1");
			await p.click("#fmt5");
			await editor.locator("ol li em").first().waitFor();
			await check();
			await p.click("#closeNote");
			await p.click("#notes");
			await check();
			await p.click("#fmt3");
			const heading = editor.locator("h2").first();
			assert.equal(
				await heading.evaluate((el) => getComputedStyle(el).fontSize),
				"20px",
			);
			await p.close();
		}
	} finally {
		await browser.close();
	}
})();
