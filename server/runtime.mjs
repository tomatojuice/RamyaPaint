import express from "express";
import { basename } from "node:path";

export async function serve(app, db, cleanup, root, port = 3180) {
  let collecting;
  function collect() {
    collecting ??= cleanup()
      .catch((err) => console.error("Storage cleanup failed", err.message))
      .finally(() => {
        collecting = undefined;
      });
    return collecting;
  }
  await collect();
  const timer = setInterval(collect, 3600000).unref();
  app.use(
    express.static(root, {
      setHeaders(res, path) {
        if (basename(path) === "sw.js")
          res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );
  app.use((err, req, res, next) =>
    res.headersSent
      ? next(err)
      : res.sendStatus(
          err.status >= 400 && err.status < 500 ? err.status : 500,
        ),
  );
  const server = app.listen(port, "0.0.0.0");
  let stopping = false;
  async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    console.log("Draining HTTP server", signal);
    // Leave five seconds of headroom before Compose forcibly kills the process.
    const deadline = setTimeout(() => {
      console.error("Shutdown timed out");
      process.exit(1);
    }, 25000);
    try {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await collecting;
      await db.end();
      console.log("Shutdown complete");
      deadline.unref();
    } catch (err) {
      console.error("Shutdown failed", err.message);
      process.exitCode = 1;
      deadline.unref();
    }
  }
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  return server;
}
