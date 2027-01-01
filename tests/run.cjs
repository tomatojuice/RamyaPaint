const openEditor = require("./open-editor.cjs");
const { chromium } = require("@playwright/test"),
  path = require("path"),
  assert = require("node:assert");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    const p = await b.newPage({locale:"ja-JP", viewport: { width: 1320, height: 864 } });
    p.setDefaultTimeout(15000);
    p.on("pageerror", (err) => console.error(err));
    p.on("console", (m) => console.log(m.text().slice(0, 140)));
    await p.goto("file://" + path.resolve("standalone/RamyaPaint.html"));
    await openEditor(p);
    await p.waitForTimeout(850);
    await p.screenshot({ path: "test-shot.png" });
    console.log(await p.locator("#saved").innerText());
    const click = (id) => p.locator("#" + id).click();
    const snapshot = () => p.locator("#art").evaluate((el) => el.toDataURL());
    const begin = await snapshot();
    await p.mouse.move(213, 214);
    await p.mouse.down();
    await p.mouse.move(412, 317, { steps: 7 });
    await p.mouse.up();
    const drawn = await snapshot();
    assert(drawn !== begin);
    await click("undo");
    assert((await snapshot()) === begin);
    await click("redo");
    assert((await snapshot()) === drawn);
    await click("notes");
    await p.locator(".tiptap").fill("テストのメモ");
    await click("insert");
    await p.waitForSelector("figure img[src]");
    await p.waitForTimeout(850);
    await p.reload();
    await openEditor(p);
    await p.waitForSelector(".row");
    assert((await snapshot()) === drawn);
    await click("notes");
    assert((await p.locator(".tiptap").innerText()).includes("テストのメモ"));
    await p.locator("figure img").click();
    await click("add");
    await click("more5");
    await click("down");
    await click("more4");
    await click("up");
    await click("addPage");
    await click("prev");
    await click("brush");
    await click("optheart");
    await click("photo");
    await p.locator("#image").setInputFiles("src/brush/brush_star.png");
    await click("close");
    await p.waitForSelector("#eye7");
    for (const id of ["project", "pdf", "png", "jpg", "txt"]) {
      await click("export");
      const dl = p.waitForEvent("download");
      await click(id);
      const file = await dl;
      console.log(file.suggestedFilename());
      if (id === "project") {
        await click("home");
        await click("rpAll");
        await p.locator("#file").setInputFiles(await file.path());
        await p.waitForSelector("dialog", { state: "hidden" });
        await p.waitForSelector("#eye7");
      }
    }
    await click("home");
    await click("rpAll");
    await click("new");
    await p.fill("#name", "動作確認");
    await click("ok");
    await p.waitForSelector("#eye1", { state: "detached" });
    await p.setViewportSize({ width: 375, height: 720 });
    await click("layers");
    await click("add");
    await click("hide2");
    await click("settings");
    await click("hide");
    await click("text");
    await p.locator("#art").click();
    await p.fill("#words", "桜");
    await click("ok");
    await p.waitForTimeout(600);
    await p.screenshot({ path: "test-phone.png" });
    console.log("OK");
  } finally {
    await b.close();
  }
})();
