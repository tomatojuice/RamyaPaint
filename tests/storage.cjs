const openEditor = require("./open-editor.cjs");
const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const { unzipSync, strFromU8 } = require("fflate");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    const ctx = await browser.newContext({locale:"ja-JP",
      viewport: { width: 375, height: 720 },
    });
    const url = require("node:url").pathToFileURL(
      path.resolve("standalone/RamyaPaint.html"),
    ).href;
    async function tab() {
      const p = await ctx.newPage();
      p.setDefaultTimeout(9000);
      p.on("pageerror", console.error);
      await p.goto(url);
      await openEditor(p);
      await p.waitForFunction(
        () => document.querySelector("#saved")?.textContent === "端末に保存済み",
      );
      await p.click("#notes");
      return p;
    }
    const a = await tab(),
      b = await tab();
    const body = async (p) =>
      p.evaluate(async () => {
        const db = await new Promise((r) => {
          const q = indexedDB.open("RamyaPaint-v2");
          q.onsuccess = () => r(q.result);
        });
        const s = db.transaction("works").objectStore("works").getAll();
        return new Promise(
          (r) => (s.onsuccess = () => r(s.result.map((v) => v.plain).sort())),
        );
      });
    async function type(p, text) {
      await p.fill(".tiptap", text);
      await p.keyboard.press("Control+s");
      await p.waitForFunction(() =>
        document.querySelector("#noteSave").textContent.includes("保存済み"),
      );
    }
    await type(a, "最初のメモ");
    await type(b, "別の文章");
    assert.deepEqual(await body(a), ["別の文章", "最初のメモ"].sort());
    console.log("Concurrent changes preserved");
    await a.evaluate(() => {
      IDBObjectStore.prototype.put = function () {
        throw new DOMException("test", "QuotaExceededError");
      };
    });
    // IndexedDB aborts a transaction if a request callback throws.
    await a.fill(".tiptap", "容量不足でも残す文章");
    await a.waitForFunction(() =>
      document.querySelector("#noteSave").textContent.includes("未保存"),
    );
    for (const id of ["plain", "backup"]) {
      await a.click("#noteSave");
      const promise = a.waitForEvent("download");
      await a.click("#" + id);
      const file = fs.readFileSync(await (await promise).path());
      assert.equal(
        id === "plain"
          ? file.toString()
          : JSON.parse(strFromU8(unzipSync(file)["notes.json"])).plain,
        "容量不足でも残す文章",
      );
    }
    assert.deepEqual(await body(a), ["別の文章", "最初のメモ"].sort());
    console.log("Failed save and recovery OK");
    await b.fill(".tiptap", "タブを離れる前");
    await b.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await b.waitForFunction(() =>
      document.querySelector("#noteSave").textContent.includes("保存済み"),
    );
    await b.reload();
    await openEditor(b);
    await b.click("#notes");
    await b.waitForSelector(".tiptap");
    assert((await b.innerText(".tiptap")).includes("タブを離れる前"));
    console.log("Page hide and reload OK");
  } finally {
    await browser.close();
  }
})();
