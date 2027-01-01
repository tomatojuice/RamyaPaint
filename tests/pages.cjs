const openEditor = require("./open-editor.cjs");
const { chromium } = require("@playwright/test");
const { zipSync, unzipSync, strToU8, strFromU8 } = require("fflate");
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    const p = await browser.newPage({
      locale: "ja-JP",
      viewport: { width: 1320, height: 864 },
    });
    p.setDefaultTimeout(20000);
    const errors = [];
    p.on("pageerror", (err) => errors.push(err.message));
    await p.addInitScript(() => {
      window.countPhotos = 0;
      const decode = Image.prototype.decode;
      Image.prototype.decode = function () {
        if (this.src.startsWith("blob:")) window.countPhotos++;
        return decode.call(this);
      };
    });
    await p.goto(pathToFileURL("standalone/RamyaPaint.html").href);
    await openEditor(p);
    const click = async (id) => {
      await p.click("#" + id);
      await p.waitForFunction(() => !document.body.inert);
    };
    const count = () => p.locator(".row").count();
    const save = async (id) => {
      await click("export");
      const download = p.waitForEvent("download");
      await click(id);
      return fs.readFileSync(await (await download).path());
    };
    await p.waitForSelector(".row");
    const before = await count();
    await click("add");
    await click("addPage");
    await click("photo");
    await p.setInputFiles("#image", "src/brush/brush_star.png");
    await click("close");
    await p.waitForSelector("#eye2");
    await click("notes");
    await click("insert");
    await p.waitForSelector("figure img[src]");
    await click("closeNote");
    await click("prev");
    await click("undo");
    assert.equal(await count(), before);
    await click("next");
    await click("undo");
    assert.equal(await count(), 1);
    await click("prev");
    await click("redo");
    assert.equal(await count(), before + 1);
    await click("next");
    await click("redo");
    assert.equal(await count(), 3);
    const files = unzipSync(await save("project"));
    const data = JSON.parse(strFromU8(files["document.json"])),
      notes = JSON.parse(strFromU8(files["notes.json"]));
    const node = notes.note.content.find((n) => n.type === "drawing");
    assert.ok(node.attrs.pageId);
    assert.equal(node.attrs.pageId, data.pages[1].id);
    node.attrs = { page: 1 };
    for (const pg of data.pages) delete pg.id;
    files["document.json"] = strToU8(JSON.stringify(data));
    files["notes.json"] = strToU8(JSON.stringify(notes));
    await click("home");
    await click("rpAll");
    await p.evaluate(() => (window.countPhotos = 0));
    await p.setInputFiles("#file", {
      name: "old.rpaint",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(zipSync(files)),
    });
    await p.waitForSelector("#eye5");
    assert.equal(await p.evaluate(() => window.countPhotos), 0);
    await click("notes");
    await p.waitForSelector("figure img[src]");
    assert.ok((await p.evaluate(() => window.countPhotos)) > 0);
    await p.click("figure img");
    await p.waitForSelector("#count:text('2 / 2')");
    assert.equal(await count(), 3);
    const pdf = await save("pdf");
    if (process.env.TEST_PDF) fs.writeFileSync(process.env.TEST_PDF, pdf);
    const text = pdf.toString("latin1");
    assert.equal(text.match(/\/Type \/Page\b/g).length, 2);
    assert.equal(
      text.indexOf("xref\n"),
      Number(text.match(/startxref\n(\d+)/)[1]),
    );
    assert.deepEqual(errors, []);
    console.log("Page undo/redo, legacy links, lazy photos and PDF OK");
  } finally {
    await browser.close();
  }
})();
