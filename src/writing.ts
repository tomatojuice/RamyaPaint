import { getStroke } from "perfect-freehand";
import type { Item, Pt } from "./model";

export const writing = {
  pencil: "鉛筆",
  sumi: "筆",
  fountain: "万年筆",
  ballpoint: "ボールペン",
  felt: "マジックペン",
};

// Stable graphite grain across redraws, undo and exports.
const paper = new Map<string, CanvasPattern>();
function graphite(c: CanvasRenderingContext2D, color: string) {
  const old = paper.get(color);
  if (old) return old;
  const tile = document.createElement("canvas");
  tile.width = tile.height = 96;
  const ctx = tile.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 96, 96);
  const pixels = ctx.getImageData(0, 0, 96, 96);
  let seed = 173;
  for (let i = 3; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels.data[i] = 30 + Math.round(220 * (seed / 4294967296) ** 1.65);
  }
  ctx.putImageData(pixels, 0, 0);
  const pattern = c.createPattern(tile, "repeat")!;
  if (paper.size >= 16) paper.delete(paper.keys().next().value!);
  paper.set(color, pattern);
  return pattern;
}

export function writeStroke(c: CanvasRenderingContext2D, o: Item) {
  const { kind: k, size: z, pts } = o;
  const pencil = k === "pencil",
    sumi = k === "sumi",
    ball = k === "ballpoint",
    nib = k === "fountain";
  const size = Math.max(1, z * (ball ? 0.23 : pencil ? 0.5 : sumi ? 1.35 : 1));
  if (pencil) c.fillStyle = graphite(c, o.color);
  let path = pts;
  if (nib || k === "felt") {
    // Use a circular tip in transformed coordinates. Its footprint on paper
    // is an angled ellipse, so stroke width depends on direction.
    const angle = nib ? -Math.PI / 4 : Math.PI / 6,
      cs = Math.cos(angle),
      sn = Math.sin(angle),
      aspect = nib ? 0.26 : 0.72;
    c.rotate(angle);
    c.scale(1, aspect);
    path = pts.map(([x, y, p]): Pt => [
      cs * x + sn * y,
      (-sn * x + cs * y) / aspect,
      p,
    ]);
  }
  const outline = getStroke(path, {
    size,
    thinning: sumi ? 0.92 : pencil ? 0.4 : nib ? 0.22 : 0,
    smoothing: pencil ? 0.2 : 0.55,
    streamline: sumi ? 0.5 : 0.26,
    simulatePressure: pts[0][2] === -1,
    start: { taper: sumi && pts.length > 2 ? size * 0.55 : 0 },
    end: { taper: sumi && pts.length > 2 ? size * 2 : 0 },
    last: true,
  });
  c.beginPath();
  for (const [x, y] of outline) c.lineTo(x, y);
  c.closePath();
  c.fill();
}
