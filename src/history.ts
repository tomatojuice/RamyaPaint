import type { Page, Layer, Item } from "./model";
// Committed point and fill arrays are immutable. Transforms replace them.
export function snapshot(p: Page): Page {
  return {
    ...p,
    layers: p.layers.map((l) => ({
      ...l,
      items: l.items.map((i) => ({ ...i })),
    })),
  };
}
function equal(a: object, b: object) {
  const x = Object.entries(a);
  return (
    x.length === Object.keys(b).length &&
    x.every(([k, v]) => Object.hasOwn(b, k) && Reflect.get(b, k) === v)
  );
}
type Step = {
  layers?: { start: number; parts: Layer[][] };
  changes: {
    index: number;
    meta?: Omit<Layer, "items">[];
    start: number;
    parts: Item[][];
  }[];
  paper: string[];
  bytes: number;
};
function delta(a: Page, b: Page) {
  const step: Step = { changes: [], paper: [a.paper, b.paper], bytes: 0 };
  if (a.layers.length !== b.layers.length) {
    const same = ({ items: x, ...u }: Layer, { items: y, ...v }: Layer) =>
      equal(u, v) &&
      x.length === y.length &&
      x.every((item, i) => equal(item, y[i]));
    let start = 0,
      end = 0;
    const x = a.layers,
      y = b.layers,
      n = Math.min(x.length, y.length);
    while (start < n && same(x[start], y[start])) start++;
    while (
      start + end < n &&
      same(x[x.length - end - 1], y[y.length - end - 1])
    )
      end++;
    step.layers = {
      start,
      parts: [x.slice(start, x.length - end), y.slice(start, y.length - end)],
    };
  } else
    a.layers.forEach(({ items: x, ...u }, index) => {
      const { items: y, ...v } = b.layers[index];
      let start = 0,
        end = 0;
      const n = Math.min(x.length, y.length);
      while (start < n && equal(x[start], y[start])) start++;
      while (
        start + end < n &&
        equal(x[x.length - end - 1], y[y.length - end - 1])
      )
        end++;
      const meta = equal(u, v) ? undefined : [u, v];
      if (meta || start + end !== Math.max(x.length, y.length))
        step.changes.push({
          index,
          meta,
          start,
          parts: [
            x.slice(start, x.length - end),
            y.slice(start, y.length - end),
          ],
        });
    });
  if (!step.layers && !step.changes.length && a.paper === b.paper) return;
  step.bytes = JSON.stringify(step).length * 2;
  return step;
}
type Stack = { undo: Step[]; redo: Step[] };
export const stacks = new Map<string, Stack>();
export function stack(p: Page) {
  const s = stacks.get(p.id) ?? { undo: [], redo: [] };
  stacks.delete(p.id);
  stacks.set(p.id, s);
  return s;
}
export function remember(a: Page, b: Page) {
  const step = delta(a, snapshot(b));
  if (!step) return;
  const s = stack(b);
  s.redo = [];
  s.undo.push(step);
  let bytes = 0,
    count = 0;
  for (const h of stacks.values())
    for (const v of [...h.undo, ...h.redo]) {
      bytes += v.bytes;
      count++;
    }
  while (count > 100 || bytes > 16 * 1024 ** 2) {
    const id = stacks.keys().next().value!;
    const h = stacks.get(id)!;
    const v = h.undo.shift() ?? h.redo.shift();
    if (v) {
      bytes -= v.bytes;
      count--;
    }
    if (!h.undo.length && !h.redo.length) stacks.delete(id);
  }
}
export function replay(p: Page, s: Step, d: 0 | 1) {
  const next = snapshot(p);
  next.paper = s.paper[d];
  if (s.layers) {
    const { start, parts } = s.layers;
    next.layers.splice(start, parts[1 - d].length, ...parts[d]);
  }
  for (const { index, meta, start, parts } of s.changes) {
    const layer = next.layers[index],
      a = layer.items;
    const items = a
      .slice(0, start)
      .concat(parts[d], a.slice(start + parts[1 - d].length));
    next.layers[index] = { ...(meta?.[d] ?? layer), items };
  }
  return snapshot(next);
}
