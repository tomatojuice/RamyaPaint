import openEditor from "./open-editor.cjs";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const result = await build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  write: false,
  define: { CLOUD: "true", FIREBASE: "{}", brushes: "{}" },
  plugins: [
    {
      name: "mock-auth",
      setup(b) {
        b.onResolve({ filter: /^firebase\// }, (args) => ({
          path: args.path,
          namespace: "mock",
        }));
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents:
            'export const initializeApp=()=>({}),createUserWithEmailAndPassword=()=>{},signInWithEmailAndPassword=()=>{},sendEmailVerification=()=>{},sendPasswordResetEmail=()=>{},getAuth=()=>({authStateReady:async()=>{},currentUser:{email:"test@example.org",emailVerified:true,getIdToken:async()=>"ok"}}),setPersistence=()=>Promise.resolve(),browserSessionPersistence={},signOut=()=>{},signInWithPopup=()=>{},GoogleAuthProvider=class{};',
        }));
      },
    },
  ],
});
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--no-sandbox", "--disable-gpu"],
});
try {
  const page = await browser.newPage({
    locale: "ja-JP",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(12000);
  let deletes = 0,
    gets = 0;
  const pending = Promise.withResolvers();
  const started = Promise.withResolvers();
  await page.route("https://paint.test/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path === "/backup") {
      gets++;
      if (gets === 2) return route.fulfill({ status: 503 });
      return route.fulfill({
        json: {
          used: 0,
          rows: gets === 1 ? [{ title: "sample", id: "abc", created: 1 }] : [],
        },
      });
    }
    if (path === "/backup/abc" && req.method() === "DELETE") {
      deletes++;
      if (deletes === 1) {
        started.resolve();
        await pending.promise;
        return route.fulfill({ status: 503 });
      }
      return route.fulfill({ status: 204 });
    }
    if (path === "/app.js")
      return route.fulfill({
        contentType: "text/javascript",
        body: result.outputFiles[0].text,
      });
    return route.fulfill({
      path: resolve("dist", path === "/" ? "index.html" : path.slice(1)),
    });
  });
  await page.goto("https://paint.test/");
  await openEditor(page);
  await page.waitForFunction(
    () => document.querySelector("#saved").textContent === "端末に保存済み",
  );
  for (const id of ["cloud", "erase0", "ok"])
    await page.click("#" + id);
  await started.promise;
  assert.ok(await page.isDisabled("#ok"));
  assert.ok(await page.isDisabled("#close"));
  await page.evaluate(() => document.getElementById("ok").click());
  await page.keyboard.press("Escape");
  assert.ok(await page.isVisible("dialog[open]"));
  pending.resolve();
  await page.waitForSelector('dialog [role="alert"]:visible');
  assert.equal(deletes, 1);
  await page.click("#ok");
  await page
    .getByText("削除しました。一覧を再読み込みしてください。")
    .waitFor();
  await page.click("#ok");
  await page.waitForSelector("dialog[open] #upload");
  assert.equal(deletes, 2);
  assert.equal(gets, 3);
  for (const id of ["close", "home", "rpAll", "del0", "ok"]) await page.click("#" + id);
  await page.waitForSelector("dialog[open] #go0");
  assert.equal(await page.locator("#shelf b").count(), 1);
  console.log(
    "Pending deletion, retry, refresh-only retry and local gallery OK",
  );
} finally {
  await browser.close();
}
