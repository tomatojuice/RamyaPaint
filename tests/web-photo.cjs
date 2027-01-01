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
    const p = await browser.newPage({
      locale: "ja-JP",
      viewport: { width: 1300, height: 820 },
    });
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto(url);
    await openEditor(p);
    await p.waitForSelector("#eye4");
    const src = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 400;
      c.height = 300;
      const g = c.getContext("2d");
      g.fillStyle = "#102030";
      g.fillRect(0, 0, 400, 300);
      g.fillStyle = "white";
      g.fillRect(130, 120, 40, 60);
      return c.toDataURL().split(",")[1];
    });
    await p.setInputFiles("#image", {
      name: "blocks.png",
      mimeType: "image/png",
      buffer: Buffer.from(src, "base64"),
    });
    await p.waitForSelector("#eye6");
    const click = (id) => p.click("#" + id);
    const rect = await p.locator("#art").boundingBox();
    const at = (x, y) => [
      rect.x + (x * rect.width) / 400,
      rect.y + (y * rect.height) / 300,
    ];
    const pixel = (x, y) =>
      p
        .locator("#art")
        .evaluate(
          (c, [x, y]) => [
            ...c.getContext("2d").getImageData(x * 4, y * 4, 1, 1).data,
          ],
          [x, y],
        );
    const drag = async (start, end) => {
      await p.mouse.move(...start);
      await p.mouse.down();
      await p.mouse.move(...end, { steps: 6 });
      await p.mouse.up();
    };
    await click("move");
    await click("plus");
    await click("plus");
    // Zoom past the original grip.
    const visible = await p.locator('[data-grip="rotate"]').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      );
    });
    assert.equal(visible, false);
    const spin = async (dx) => {
      const b = await p.locator("#spinPhoto").boundingBox();
      const x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      await drag([x, y], [x + dx, y]);
    };
    await spin(60);
    assert.equal(await p.inputValue("#degrees"), "30");
    await click("undo");
    assert.equal(await p.inputValue("#degrees"), "0");
    await click("fit");
    await click("fill");
    assert.equal(await p.locator(".row.active b").textContent(), "写真");
    await p.mouse.click(...at(150, 150));
    const ink = await pixel(150, 150);
    await click("move");
    await drag(at(200, 150), at(270, 150));
    const dark = [16, 32, 48, 255];
    assert.deepEqual(ink, [237, 80, 121, 255]);
    assert.deepEqual(await pixel(220, 150), ink);
    assert.deepEqual(await pixel(150, 150), dark);
    await spin(180);
    assert.equal(await p.inputValue("#degrees"), "90");
    assert.deepEqual(await pixel(270, 100), ink);
    assert.deepEqual(await pixel(220, 150), dark);
    await click("undo");
    assert.deepEqual(await pixel(220, 150), ink);
    await click("redo");
    assert.deepEqual(await pixel(270, 100), ink);
    await click("fill");
    await p.mouse.click(...at(270, 150));
    assert.deepEqual(await pixel(270, 150), ink);
    await click("undo");
    assert.deepEqual(await pixel(270, 150), dark);
    await click("move");
    await click("minus");
    const handle = await p.locator('[data-grip="rotate"]').boundingBox();
    await drag(
      [handle.x + handle.width / 2, handle.y + handle.height / 2],
      at(256, 40),
    );
    assert(Math.abs(Number(await p.inputValue("#degrees"))) < 1);
    assert.deepEqual(await pixel(220, 150), ink);
    await click("fit");
    await click("export");
    const dl = p.waitForEvent("download");
    await click("project");
    const file = await dl;
    await click("home");
    await click("rpAll");
    await p.setInputFiles("#file", await file.path());
    await p.waitForSelector("dialog", { state: "hidden" });
    await p.waitForSelector("#brush.active");
    assert.deepEqual(await pixel(220, 150), ink);
    assert.deepEqual(await pixel(150, 150), dark);
    const { unzipSync, strFromU8 } = require("fflate");
    const files = unzipSync(fs.readFileSync(await file.path()));
    const raw = strFromU8(files["document.json"]);
    const doc = JSON.parse(raw);
    assert.equal(doc.format, 2);
    assert(!raw.includes("base64,"));
    const photo = doc.pages[0].layers[5].items[0];
    assert(files["assets/" + photo.assetId]);
    assert.equal(
      require("node:crypto")
        .createHash("sha256")
        .update(files["assets/" + photo.assetId])
        .digest("hex"),
      photo.assetId.split(".")[0],
    );
    await p.waitForFunction(() =>
      document.querySelector("#saved").textContent.includes("保存済み"),
    );
    const counts = await p.evaluate(async () => {
      const read = (q) => new Promise((r) => (q.onsuccess = () => r(q.result)));
      const db = await read(indexedDB.open("RamyaPaint-v2"));
      const tx = db.transaction(["works", "assets", "refs"]);
      const metas = await read(tx.objectStore("works").getAll());
      return [
        metas.length,
        metas[0].pages,
        await read(tx.objectStore("assets").count()),
        await read(tx.objectStore("refs").getAll()),
      ];
    });
    assert.deepEqual(counts, [2, undefined, 1, [2]]);
    await click("move");
    await drag(at(270, 150), at(200, 150));
    assert.deepEqual(await pixel(150, 150), ink);
    const corner = await p.locator('[data-grip="se"]').boundingBox();
    await drag(
      [corner.x + corner.width / 2, corner.y + corner.height / 2],
      at(200, 150),
    );
    assert.deepEqual(await pixel(75, 75), ink);
    assert.deepEqual(await pixel(110, 75), dark);
    assert.deepEqual(errors, []);
    console.log("HTTP photo fill, rotation, undo and reload passed");
  } finally {
    await browser.close();
    server.close();
  }
})();
