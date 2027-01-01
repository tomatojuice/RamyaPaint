const openEditor = require("./open-editor.cjs");
const { chromium } = require("@playwright/test"),
  assert = require("node:assert/strict"),
  path = require("node:path");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    for (const mobile of [true, false]) {
      const p = await b.newPage({locale:"ja-JP",
        viewport: mobile
          ? { width: 375, height: 730 }
          : { width: 1280, height: 820 },
        isMobile: mobile,
        hasTouch: mobile,
      });
      p.setDefaultTimeout(6000);
      const errs = [];
      p.on("pageerror", (e) => {
        errs.push(e);
        console.log(e.message);
      });
      await p.goto("file://" + path.resolve("standalone/RamyaPaint.html"));
      await openEditor(p);
      const el = (id) => p.locator("#" + id),
        click = (id) => el(id).click();
      await el("eye4").waitFor({ state: "attached" });
      const tick = () =>
        p.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            ),
        );
      const hash = async (id = "liveCanvas") => {
        await tick();
        return el(id).evaluate((c) => {
          const pix = new Uint32Array(
            c.getContext("2d").getImageData(0, 0, c.width, c.height).data
              .buffer,
          );
          let h = 1;
          for (const v of pix) h = Math.imul(h ^ v, 16777619);
          return h;
        });
      };
      const input = (id, v) =>
        el(id).evaluate((e, v) => {
          e.value = v;
          e.dispatchEvent(new Event("input", { bubbles: true }));
        }, v);
      const initial = await hash("art");
      if (mobile) await click("settings");
      const line = await hash("brushSample");
      await input("size", 28);
      assert.notEqual(await hash("brushSample"), line);
      if (mobile) await click("hide");
      await click("text");
      await click("art");
      const empty = await hash();
      await el("words").fill("メモを入力中よ");
      const filled = await hash();
      assert.notEqual(filled, empty);
      await input("font", 76);
      const large = await hash();
      assert.notEqual(large, filled);
      await input("textColor", "#0075aa");
      assert.notEqual(await hash(), large);
      assert.equal(await hash("art"), initial);
      const view = await el("liveCanvas").boundingBox(),
        panel = await el("words").boundingBox();
      assert(
        mobile
          ? view.y + view.height <= panel.y
          : view.x + view.width <= panel.x,
      );
      assert(Math.abs(view.width / view.height - 4 / 3) < 0.02);
      await p.screenshot({ path: "/tmp/text" + mobile + ".png" });
      await click("close");
      assert.equal(await hash("art"), initial);
      assert(await el("undo").isDisabled());
      await click("art");
      await el("words").fill("文字");
      await input("font", 80);
      await click("ok");
      const done = await hash("art");
      assert.notEqual(done, initial);
      await click("undo");
      assert.equal(await hash("art"), initial);
      await click("redo");
      assert.equal(await hash("art"), done);
      await el("image").setInputFiles("src/pwa/icon-192.png");
      await el("eye6").waitFor({ state: "attached" });
      const before = await hash("art");
      const open = async () => {
        if (mobile) await click("layers");
        await click("more5");
      };
      await open();
      let old = await hash();
      for (const [id, value] of [
        ["scale", 64],
        ["rotation", 25.5],
        ["opacity", 75],
        ["blend", "multiply"],
        ["light", 130],
        ["sat", 40],
      ]) {
        if (!(await el(id).count())) continue;
        await input(id, value);
        const next = await hash();
        assert.notEqual(next, old, id);
        old = next;
      }
      await p.screenshot({ path: "/tmp/layer" + mobile + ".png" });
      await p.keyboard.press("Escape");
      assert.equal(await hash("art"), before);
      await open();
      await input("scale", 54);
      await input("rotation", -32);
      await input("opacity", 62);
      await click("ok");
      assert.notEqual(await hash("art"), before);
      await click("undo");
      assert.equal(await hash("art"), before);
      assert.deepEqual(errs, []);
      console.log("Live preview passed", mobile ? "phone" : "desktop");
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
