import { fork } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import express from "express";
import { serve } from "./runtime.mjs";

if (process.send) {
  const app = express();
  let completed = false;
  app.get("/slow", async (req, res) => {
    process.send("pending");
    await once(process, "message");
    completed = true;
    res.send("complete");
  });
  const db = {
    async end() {
      assert.ok(completed);
      process.send("db closed");
    },
  };
  const server = await serve(
    app,
    db,
    async () => {},
    fileURLToPath(new URL("../dist/", import.meta.url)),
    0,
  );
  await once(server, "listening");
  process.send(server.address().port);
} else {
  for (const signal of ["SIGTERM", "SIGINT"]) {
    const child = fork(fileURLToPath(import.meta.url), [], {
      silent: true,
      timeout: 15000,
      killSignal: "SIGKILL",
    });
    child.stderr.pipe(process.stderr);
    const exited = once(child, "exit");
    try {
      const [port] = await once(child, "message");
      const base = "http://127.0.0.1:" + port;
      for (const path of ["/sw.js?v=2", "/index.html"]) {
        const res = await fetch(base + path);
        assert.equal(res.status, 200);
        assert.equal(
          res.headers.get("cache-control") === "no-cache",
          path.startsWith("/sw"),
        );
        await res.arrayBuffer();
      }
      const pending = once(child, "message");
      const response = fetch(base + "/slow").then((r) => r.text());
      assert.equal((await pending)[0], "pending");
      const draining = once(child.stdout, "data");
      child.kill(signal);
      assert.match(String((await draining)[0]), /Draining HTTP/);
      const closed = once(child, "message");
      child.send("continue");
      assert.equal(await response, "complete");
      assert.equal((await closed)[0], "db closed");
      assert.deepEqual(await exited, [0, null]);
      console.log(signal, "cache and graceful shutdown OK");
    } finally {
      child.kill("SIGKILL");
    }
  }
}
