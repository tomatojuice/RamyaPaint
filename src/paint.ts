import { assetURL, retain } from "./assets";
import { writing, writeStroke } from "./writing";
import { getStroke } from "perfect-freehand";
import { scene } from "./scene";
import type { Item, Page, Work, Layer, PhotoFill } from "./model";
declare const brushes: Record<string, string>;
export const stamps = Object.keys(brushes);
export function surface(w: number, h: number) {
  const a = document.createElement("canvas");
  a.width = w;
  a.height = h;
  return a;
}
type C = CanvasRenderingContext2D;
let imgs = new Map<string, HTMLImageElement>();
function picture(src: string) {
  if (!imgs.has(src)) {
    const im = new Image();
    im.src = src.startsWith("data:") ? src : assetURL(src);
    imgs.set(src, im);
  }
  return imgs.get(src)!;
}
async function decodePage(page: Page) {
  const next = new Map<string, HTMLImageElement>();
  const keys = new Set(Object.values(brushes));
  for (const l of page.layers)
    for (const item of l.items) if (item.assetId) keys.add(item.assetId);
  for (const src of keys) {
    let im = imgs.get(src);
    if (!im) {
      im = new Image();
      im.src = src.startsWith("data:") ? src : assetURL(src);
      await im.decode();
    }
    next.set(src, im);
  }
  return next;
}
export async function activate(page: Page) {
  imgs = await decodePage(page);
  painted = new WeakMap();
}
export async function prepare(w: Work) {
  await Promise.all(Object.values(brushes).map(preload));
  await activate(w.pages[0]);
  retain(w);
}
export async function renderPage(w: Work, page: Page) {
  const temp = await decodePage(page);
  const active = imgs,
    old = painted;
  try {
    imgs = temp;
    painted = new WeakMap();
    return render(w, page);
  } finally {
    imgs = active;
    painted = old;
  }
}
function fill(c: C, x: number, y: number, color: string) {
  const { width: w, height: h } = c.canvas;
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || x >= w || y < 0 || y >= h) return;
  const img = c.getImageData(0, 0, w, h),
    a = new Uint32Array(img.data.buffer),
    k = x + y * w,
    prev = a[k];
  const b = new Uint32Array(
    new Uint8Array([
      ...color
        .slice(1)
        .match(/../g)!
        .map((s) => parseInt(s, 16)),
      Math.round(c.globalAlpha * 255),
    ]).buffer,
  )[0];
  if (prev === b) return;
  const q = new Uint32Array(w * h);
  q[0] = k;
  a[k] = b;
  let n = 1;
  function add(i: number) {
    if (a[i] === prev) {
      a[i] = b;
      q[n++] = i;
    }
  }
  for (let j = 0; j < n; j++) {
    let i = q[j];
    if (i % w) add(i - 1);
    if (i % w < w - 1) add(i + 1);
    if (i >= w) add(i - w);
    if (i < w * (h - 1)) add(i + w);
  }
  c.putImageData(img, 0, 0);
}
// Project the click through the inverse photo transform. A seed belongs to
// the source image, never to a fixed pixel on the document canvas.
export function localFill(photo: Item, bucket: Item): PhotoFill | undefined {
  const [[x, y], [right, bottom]] = photo.pts;
  const dx = bucket.pts[0][0] - (x + right) / 2,
    dy = bucket.pts[0][1] - (y + bottom) / 2;
  const cs = Math.cos(photo.angle ?? 0),
    sn = Math.sin(photo.angle ?? 0);
  const u = 0.5 + (dx * cs + dy * sn) / (right - x),
    v = 0.5 + (dy * cs - dx * sn) / (bottom - y);
  if (u >= 0 && v >= 0 && u < 1 && v < 1)
    return { u, v, color: bucket.color, alpha: bucket.alpha };
}

// Draft transforms share the same immutable fill array. Rebuild only after
// loading or restoring a history snapshot, never while dragging the image.
let painted = new WeakMap<PhotoFill[], HTMLCanvasElement>();
function photoPixels(photo: Item) {
  const src = picture(photo.assetId!),
    seeds = photo.fills;
  if (!seeds?.length) return src;
  const cached = painted.get(seeds);
  if (cached) return cached;
  const out = surface(src.naturalWidth, src.naturalHeight);
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  for (const seed of seeds) applySeed(ctx, seed);
  painted.set(seeds, out);
  return out;
}
function applySeed(ctx: C, seed: PhotoFill) {
  ctx.globalAlpha = seed.alpha;
  fill(ctx, seed.u * ctx.canvas.width, seed.v * ctx.canvas.height, seed.color);
}
export function paintPhoto(photo: Item, seed: PhotoFill) {
  const src = photoPixels(photo);
  const out = surface(src.width, src.height);
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  applySeed(ctx, seed);
  if (photo.fills) painted.delete(photo.fills);
  photo.fills = [...(photo.fills ?? []), seed];
  painted.set(photo.fills, out);
}
export function draw(c: C, o: Item) {
  const { kind: k, pts: p, size: z, color } = o,
    [x, y] = p[0],
    [u, v] = p[p.length - 1],
    w = u - x,
    h = v - y;
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  c.lineWidth = z;
  c.fillStyle = c.strokeStyle = color;
  c.globalAlpha = o.alpha;
  if (k === "backdrop") c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  else if (k === "scene") {
    c.translate(x, y);
    scene(c, o.seed!);
  } else if (k === "photo") {
    if ("filter" in c)
      c.filter =
        "brightness(" +
        (o.brightness ?? 100) +
        "%) saturate(" +
        (o.sat ?? 100) +
        "%)";
    c.translate(x + w / 2, y + h / 2);
    c.rotate(o.angle ?? 0);
    c.drawImage(photoPixels(o), -w / 2, -h / 2, w, h);
  } else if (k === "fill") fill(c, x, y, color);
  else if (k === "text") {
    c.font = "600 " + z + 'px "Noto Sans CJK JP", "Hiragino Sans", sans-serif';
    c.textBaseline = "top";
    o.text!.split("\n").forEach((s, i) => c.fillText(s, x, y + i * z * 1.3));
  } else if (["line", "rect", "oval", "arrow", "block"].includes(k)) {
    c.beginPath();
    if (k === "rect") c.rect(x, y, w, h);
    else if (k === "block") {
      c.globalAlpha = 1;
      c.fillRect(x, y, w, h);
    } else if (k === "oval")
      c.ellipse(
        x + w / 2,
        y + h / 2,
        Math.abs(w / 2),
        Math.abs(h / 2),
        0,
        0,
        7,
      );
    else {
      c.moveTo(x, y);
      c.lineTo(u, v);
      if (k === "arrow")
        for (const d of [-0.56, 0.56]) {
          const a = Math.atan2(h, w) + d;
          c.moveTo(u, v);
          c.lineTo(u - 3.2 * z * Math.cos(a), v - 3.2 * z * Math.sin(a));
        }
    }
    c.stroke();
  } else if (Object.hasOwn(writing, k)) {
    writeStroke(c, o);
  } else if (stamps.includes(k)) {
    const t = surface(96, 96),
      a = t.getContext("2d")!;
    a.drawImage(picture(brushes[k]), 0, 0, 96, 96);
    a.globalCompositeOperation = "source-in";
    a.fillStyle = color;
    a.fillRect(0, 0, 96, 96);
    const stamp = (x: number, y: number) =>
      c.drawImage(t, x - z / 2, y - z / 2, z, z);
    stamp(x, y);
    let step = Math.max(1, z * (["heart", "star"].includes(k) ? 1.12 : 0.2)),
      remain = step;
    for (let i = 1; i < p.length; i++) {
      const [a, b] = p[i - 1],
        dx = p[i][0] - a,
        dy = p[i][1] - b,
        len = Math.hypot(dx, dy);
      for (; remain <= len; remain += step)
        stamp(a + (dx * remain) / len, b + (dy * remain) / len);
      remain -= len;
    }
  } else {
    if (k === "erase") c.globalCompositeOperation = "destination-out";
    if (k === "marker") c.globalAlpha *= 0.34;
    if (k === "glow") {
      c.shadowColor = color;
      c.shadowBlur = z;
      c.fillStyle = "#ffffff";
    }
    const points = getStroke(p, {
      size: z,
      thinning: k === "pen" ? 0.62 : 0,
      smoothing: 0.62,
      streamline: 0.45,
      simulatePressure: p[0][2] === -1,
      last: true,
    });
    c.beginPath();
    for (const [a, b] of points) c.lineTo(a, b);
    c.closePath();
    c.fill();
  }
  c.restore();
}
export function paper(c: C, style: string, w: number, h: number) {
  if (style === "透明") return;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, w, h);
  if (style === "白紙") return;
  c.fillStyle = c.strokeStyle = "#cdd9e5";
  c.lineWidth = 1;
  c.beginPath();
  const gap = Math.max(16, Math.round(w / 32));
  for (let y = gap; y < h; y += gap) {
    if (style === "ドット") {
      for (let x = gap; x < w; x += gap) c.fillRect(x, y, 3, 3);
      continue;
    }
    c.moveTo(0, y);
    c.lineTo(w, y);
  }
  if (style === "方眼")
    for (let x = gap; x < w; x += gap) {
      c.moveTo(x, 0);
      c.lineTo(x, h);
    }
  c.stroke();
}
export function layerDraw(c: C, l: Layer) {
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  for (const o of l.items) draw(c, o);
}
export function composite(c: C, s: HTMLCanvasElement, l: Layer) {
  if (!l.show) return;
  c.save();
  c.globalAlpha = l.opacity;
  c.globalCompositeOperation = l.blend;
  c.drawImage(s, 0, 0);
  c.restore();
}
export function render(w: Work, p: Page) {
  const out = surface(w.w, w.h),
    tmp = surface(w.w, w.h),
    c = out.getContext("2d")!;
  paper(c, p.paper, w.w, w.h);
  for (const l of p.layers)
    if (l.show) {
      layerDraw(tmp.getContext("2d")!, l);
      composite(c, tmp, l);
    }
  tmp.width = 0;
  return out;
}
export function thumb(a: HTMLCanvasElement, n = 420) {
  const r = Math.min(1, n / Math.max(a.width, a.height)),
    b = surface(Math.ceil(a.width * r), Math.ceil(a.height * r));
  b.getContext("2d")!.drawImage(a, 0, 0, b.width, b.height);
  return b.toDataURL("image/webp", 0.8);
}
export function hit(o: Item, x: number, y: number) {
  if (o.kind === "backdrop") return false;
  const [a, b] = o.pts[0],
    [u, v] = o.pts.at(-1)!,
    z = o.size;
  if (o.kind === "photo" && o.angle) {
    const cx = (a + u) / 2,
      cy = (b + v) / 2,
      dx = x - cx,
      dy = y - cy;
    x = cx + dx * Math.cos(o.angle) + dy * Math.sin(o.angle);
    y = cy - dx * Math.sin(o.angle) + dy * Math.cos(o.angle);
  }
  if (o.kind === "text")
    return (
      x >= a - 8 &&
      x < a + Math.max(...o.text!.split("\n").map((s) => s.length)) * z + 10 &&
      y >= b - 8 &&
      y < b + z * 1.3 * o.text!.split("\n").length
    );
  if (["rect", "oval", "line", "arrow", "block", "photo"].includes(o.kind))
    return (
      x >= Math.min(a, u) - 8 &&
      x <= Math.max(a, u) + 8 &&
      y >= Math.min(b, v) - 8 &&
      y <= Math.max(b, v) + 8
    );
  return o.pts.some(
    ([i, j]) => Math.hypot(i - x, j - y) < Math.max(16, z * 0.65),
  );
}
export async function preload(src: string) {
  await picture(src).decode();
}
