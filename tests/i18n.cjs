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
    const p = await browser.newPage({
      locale: "fr-FR",
      viewport: { width: 375, height: 750 },
      hasTouch: true,
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(5000);
    const lang = () => p.getAttribute("html", "lang");
    async function select(value) {
      await p.click("#language");
      await p.click('[data-lang="' + value + '"]');
      await p.waitForSelector("#languageMenu", { state: "detached" });
    }
    await p.goto(pathToFileURL("standalone/RamyaPaint.html").href);
    await openEditor(p);
    await p.waitForSelector(".row", { state: "attached" });
    assert.equal(await lang(), "en");
    await p.click("#notes");
    await p.locator(".tiptap").fill("ノート 写真 नमस्ते");
    await p.click("#closeNote");
    const title = await p.innerText("#title b");
    for (const code of ["ja", "zh-CN", "ko", "es", "pt-BR", "en", "ru", "hi"]) {
      await select(code);
      const dict = require("../src/i18n/locales/" + code + ".json");
      assert.equal(await lang(), code);
      assert.equal(await p.getAttribute("#export", "title"), dict["書き出す"]);
      assert.equal(await p.innerText("#title b"), title);
      assert.equal(
        await p.textContent("#rows .row:first-child b"),
        dict["スケッチ"],
      );
      assert.equal(await p.getAttribute("#eye0", "title"), dict["表示切替"]);
      assert(
        await p.evaluate(
          () =>
            document.querySelector("#export").getBoundingClientRect().right <=
            innerWidth + 1,
        ),
      );
      await p.click("#help");
      assert.equal(await p.locator("dialog details").count(), 12);
      await p.fill("#findHelp", dict["言語"]);
      assert((await p.locator("dialog details[open]").count()) > 0);
      await p.click("#close");
    }
    await p.click("#notes");
    assert((await p.innerText(".tiptap")).includes("ノート 写真 नमस्ते"));
    await p.reload();
    await openEditor(p);
    await p.waitForSelector(".row", { state: "attached" });
    assert.equal(await lang(), "hi");
    await select("auto");
    assert.equal(await lang(), "en");
    for (const [locale, want] of [
      ["zh-TW", "en"],
      ["ru-RU", "ru"],
      ["hi-IN", "hi"],
      ["pt-PT", "pt-BR"],
      ["ja-JP", "ja"],
    ]) {
      await p.evaluate((code) => {
        Object.defineProperty(navigator, "language", {
          value: code,
          configurable: true,
        });
        window.dispatchEvent(new Event("languagechange"));
      }, locale);
      assert.equal(await lang(), want);
    }
    assert.deepEqual(errors, []);
    console.log(
      "8 languages, help search, persistence, notes and fallback passed",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
