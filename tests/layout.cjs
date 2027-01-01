const assert = require("node:assert/strict");
const fs = require("node:fs");
for (const dir of ["", "ja/", "en/", "zh-CN/", "ko/", "es/", "pt-BR/", "hi/", "ru/"]) {
 for (const file of ["index", "help"]) {
  const html = fs.readFileSync("dist/" + dir + file + ".html", "utf8");
  const safe = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi, (_, body) => {
    const data = JSON.parse(body);
    assert.equal(data["@type"], file === "help" ? "WebPage" : "WebApplication");
    return "";
  });
  assert(!/<style\b|\sstyle=|<script(?!\s+src=)|<!--\s*(icon:|guide)/i.test(safe));
  const refs = [...html.matchAll(/(?:href|src)="\.?\/([^"]+\.(?:js|css|png|webmanifest))"/g)].map(m=>m[1]);
  for (const ref of refs) assert(fs.existsSync("dist/" + ref), ref);
  for (const ref of ["global.css", "help.css","seo.js","seo.css", file==="help"?"help.js":"app.js"]) assert(refs.includes(ref), ref);
 }
}
const local = fs.readFileSync("standalone/RamyaPaint.html", "utf8");
assert(!/<link\b[^>]*rel="stylesheet"|<script\s+src=/.test(local));
console.log("External styles and scripts, independent offline document OK");
