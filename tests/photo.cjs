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
    for (const mobile of [false, true]) {
      const p = await b.newPage({locale:"ja-JP",
        viewport: mobile
          ? { width: 375, height: 730 }
          : { width: 1300, height: 820 },
        hasTouch: mobile,
        isMobile: mobile,
      });
      const errs = [];
      p.on("pageerror", (e) => {
        errs.push(e);
        console.error(e);
      });
      p.setDefaultTimeout(4000);
      await p.goto("file://" + path.resolve("standalone/RamyaPaint.html"));
      await openEditor(p);
      const el = (id) => p.locator("#" + id),
        attached = { state: "attached" };
      await el("eye4").waitFor(attached);
      await el("image").setInputFiles("src/pwa/icon-192.png");
      await el("eye6").waitFor(attached);
      const frame = el("photoFrame"),
        box = () => frame.boundingBox();
      assert(await frame.isHidden());
      const click = async (id) => {
        if (mobile) {
          if (id === "move") await el(id).tap();
          else {
            const q = await el(id).boundingBox();
            await touch("Start", [q.x + q.width / 2, q.y + q.height / 2]);
            await touch("End");
          }
          await p.waitForTimeout(320);
        } else await el(id).click();
      };
      await click("move");
      await frame.waitFor();
      const cdp = await p.context().newCDPSession(p);
      const touch = (type, ...points) =>
        cdp.send("Input.dispatchTouchEvent", {
          type: "touch" + type,
          touchPoints: points.map(([x, y], id) => ({ x, y, id: id + 1 })),
        });
      async function drag({ x, y, width, height }, dx, dy) {
        x += width / 2;
        y += height / 2;
        if (mobile) {
          await touch("Start", [x, y]);
          await touch("Move", [x + dx, y + dy]);
          await p.waitForTimeout(130);
          await touch("End");
        } else {
          await p.mouse.move(x, y);
          await p.mouse.down();
          await p.mouse.move(x + dx, y + dy, { steps: 3 });
          await p.mouse.up();
        }
        await p.waitForTimeout(mobile ? 650 : 90);
      }
      const grip = (key) =>
        frame.locator("[data-grip=" + key + "]").boundingBox();
      const start = await box();
      await drag(await grip("se"), -68, -68);
      const small = await box();
      assert(small.width < start.width - 55 && Math.abs(small.x - start.x) < 2);
      await click("undo");
      assert(Math.abs((await box()).width - start.width) < 2);
      await click("redo");
      assert(Math.abs((await box()).width - small.width) < 2);
      await drag(small, 22, 20);
      assert(Math.abs((await box()).x - small.x - 22) < 2);
      await drag(await grip("rotate"), 56, 10);
      const transform = () => frame.evaluate((f) => f.style.transform);
      assert(!(await transform()).includes("rotate(0rad)"));
      await click("angleReset");
      assert.equal(await el("degrees").inputValue(), "0");
      await drag(await el("spinPhoto").boundingBox(), 40, 0);
      assert.equal(await el("degrees").inputValue(), "20");
      await click("undo");
      await click("angleLeft");
      assert.equal(await el("degrees").inputValue(), "-1");
      await el("degrees").fill("6.5");
      await el("degrees").press("Enter");
      await click("angleRight");
      assert.equal(await el("degrees").inputValue(), "7.5");
      const angle = await transform();
      assert(!angle.includes("rotate(0rad)"), angle);
      if (mobile) {
        const ratio = () => el("ratio").innerText(),
          before = await ratio();
        await touch("Start", [135, 350]);
        await touch("Start", [135, 350], [235, 350]);
        await touch("Move", [120, 350], [250, 350]);
        await touch("Move", [105, 350], [265, 350]);
        await touch("End");
        await p.waitForTimeout(150);
        assert.notEqual(await ratio(), before);
        await click("ratio");
      }
      if (!mobile) {
        await click("export");
        const dl = p.waitForEvent("download");
        await click("project");
        const file = await dl;
        await click("home");
        await click("rpAll");
        await el("file").setInputFiles(await file.path());
        await p.waitForSelector("dialog", { state: "hidden" });
        await p.waitForFunction(() =>
          document.getElementById("brush").classList.contains("active"),
        );
        await click("move");
        await frame.waitFor();
        assert.equal(await transform(), angle);
      }
      await click("brush");
      assert(await frame.isHidden());
      assert.equal(await p.locator(".row.active b").textContent(), "書き込み");
      const pixels = () => el("art").evaluate((el) => el.toDataURL());
      const beforeInk = await pixels();
      await drag(await el("art").boundingBox(), 45, 15);
      assert.notEqual(await pixels(), beforeInk);
      if (!mobile) {
        const strokes = new Set();
        const bounds = await el("art").boundingBox();
        for (const key of ["pencil", "sumi", "fountain", "ballpoint", "felt"]) {
          await click("brush");
          await click("opt" + key);
          await p.mouse.move(bounds.x + 80, bounds.y + 110);
          await p.mouse.down();
          for (let i = 1; i <= 30; i++)
            await p.mouse.move(
              bounds.x + 80 + i * 7,
              bounds.y + 110 + Math.sin(i * 0.21) * 35,
            );
          await p.mouse.up();
          const drawn = await pixels();
          strokes.add(drawn);
          await click("undo");
          assert.notEqual(await pixels(), drawn);
          await click("redo");
          assert.equal(await pixels(), drawn);
          await click("undo");
        }
        assert.equal(strokes.size, 5);
      }
      assert.deepEqual(errs, []);
      console.log("Photo transform passed", mobile ? "touch" : "mouse");
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
