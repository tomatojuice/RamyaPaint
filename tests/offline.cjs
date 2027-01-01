const openEditor = require("./open-editor.cjs");
const { chromium } = require("@playwright/test"),
  assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs");
(async () => {
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname.slice(1).replace(/^(?:([a-z]{2}(?:-[A-Z]{2})?\/))?$/, "$1index.html");
    if (!/^(?:[a-z]{2}(?:-[A-Z]{2})?\/)?[\w-]+\.[\w-]+$/.test(path) || !fs.existsSync("dist/" + path)) {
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
    res.end(fs.readFileSync("dist/" + path));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    const ctx = await browser.newContext({locale:"ja-JP",
      viewport: { width: 375, height: 740 },
    });
    ctx.setDefaultTimeout(10000);
    ctx.on("page", (p) => p.on("pageerror", (e) => console.error(e)));
    let p = await ctx.newPage();
    await p.goto(url);
    await openEditor(p);
    await p.click("#help");
    await p.waitForFunction(() =>
      document.querySelector("#offlineState").textContent.includes("準備完了"),
    );
    await p.screenshot({ path: "test-guide.png" });
    const paths = await p.evaluate(async () => {
      const keys = await caches.keys();
      return (await (await caches.open(keys[0])).keys()).map(
        (r) => new URL(r.url).pathname,
      );
    });
    assert.deepEqual(
      paths.sort(),
      [
        "/",
        ...["ja","en","zh-CN","ko","es","pt-BR","hi","ru"].flatMap(code=>["/"+code+"/","/"+code+"/help.html"]),
        "/home.css",
        "/seo.css",
        "/seo.js",
        "/help.html",
        "/app.js",
        "/help.js",
        "/global.css",
        "/editor.css",
        "/notebook.css",
        "/responsive.css",
        "/dialogs.css",
        "/help.css",
        "/manifest.webmanifest",
        "/icon-180.png",
        "/icon-192.png",
        "/icon-512.png",
      ].sort(),
    );
    await p.click("#close");
    await p.waitForFunction(
      () => document.querySelector("#saved").textContent === "端末に保存済み",
    );
    await p.close();
    await ctx.setOffline(true);
    server.close();
    p = await ctx.newPage();
    await p.goto(url);
    await openEditor(p);
    await p.waitForSelector(".row", { state: "attached" });
    await p.screenshot({ path: "test-mobile.png" });
    await p.click("#notes");
    await p.fill(".tiptap", "通信なしで描く");
    await p.click("#insert");
    await p.waitForSelector("figure img[src]");
    await p.click("figure img");
    await p.locator("#art").click();
    await p.waitForSelector("#undo:enabled");
    await p.waitForFunction(
      () => document.querySelector("#saved").textContent === "端末に保存済み",
    );
    const image = await p.locator("#art").evaluate((c) => c.toDataURL());
    await p.reload();
    await openEditor(p);
    await p.waitForSelector(".row", { state: "attached" });
    assert(image === (await p.locator("#art").evaluate((c) => c.toDataURL())));
    await p.click("#notes");
    await p.waitForSelector("figure img[src]");
    assert((await p.innerText(".tiptap")).includes("通信なしで描く"));
    await p.click("#closeNote");
    await p.click("#help");
    await p.fill("#findHelp", "筆圧");
    assert.equal(await p.locator(".guide details[open]").count(), 1);
    await p.goto(url + "help.html");
    await p.fill("#findHelp", "レイヤー");
    assert((await p.locator("details[open]").count()) > 0);
    await p.click("#language");
    await p.click('[data-lang="ru"]');
    await p.fill("#findHelp","кисть");
    assert(await p.locator("details[open]").count()>0);
    await p.goto(url + "index.html");
    assert.equal(await p.getAttribute("html","lang"),"ru");
    await p.waitForSelector(".row", { state: "attached" });
    assert(
      await p.evaluate(() =>
        fetch("/backup")
          .then(() => false)
          .catch(() => true),
      ),
    );
    console.log(
      "Offline relaunch, editing, persistence, help and cache isolation OK",
    );
  } finally {
    server.close();
    await browser.close();
  }
})();
