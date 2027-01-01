const assert = require("node:assert/strict");
const fs = require("node:fs");
for (const file of ["index", "help"]) {
  const html = fs.readFileSync("dist/" + file + ".html", "utf8");
  assert(!/<style\b|\sstyle=|<script(?!\s+src=)|<!--\s*(icon:|guide)/i.test(html));
  const refs = [...html.matchAll(/(?:href|src)="\.\/([^"]+)"/g)].map(m=>m[1]);
  for (const ref of refs) assert(fs.existsSync("dist/" + ref), ref);
  for (const ref of ["global.css", "help.css", file==="help"?"help.js":"app.js"]) assert(refs.includes(ref), ref);
}
const local = fs.readFileSync("standalone/RamyaPaint.html", "utf8");
assert(!/<link\b[^>]*rel="stylesheet"|<script\s+src=/.test(local));
console.log("External styles and scripts, independent offline document OK");
