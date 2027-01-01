import assert from "node:assert/strict";
import { build } from "esbuild";
const bundle = await build({
  entryPoints: ["src/history.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { stack, remember, replay, snapshot, stacks } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);
const p = {
  id: "A",
  paper: "A",
  layers: [{ name: "one", items: [{ pts: [[0, 0, 1]] }] }],
};
const q = snapshot(p);
q.layers.push({ name: "two", items: [] });
remember(p, q);
const step = stack(p).undo[0];
assert.equal(step.layers.parts[0].length, 0);
assert.deepEqual(replay(q, step, 0), p);
assert.deepEqual(replay(p, step, 1), q);
for (let i = 0; i < 110; i++) {
  const a = snapshot(p);
  p.layers[0].items.push({ pts: [[i, i, 1]] });
  remember(a, p);
}
assert.equal(stack(p).undo.length, 100);
const a = snapshot(p);
p.layers[0].items.push({ text: "A".repeat(9 * 1024 ** 2) });
remember(a, p);
assert.equal(stacks.size, 0);
console.log("History delta and global budgets OK");
