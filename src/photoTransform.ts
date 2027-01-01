import { RotateCw } from "lucide";
import { Item, Pt } from "./model";
import { art, stage, w, l } from "./session";
import { mode } from "./tools";
import { zoom } from "./viewport";
import { hit, layerDraw } from "./paint";
import { paint, change, a } from "./canvas";
import { icon, field, click, toast } from "./ui";

const frame = document.createElement("div");
frame.id = "photoFrame";
frame.hidden = true;
stage.append(frame);
for (const name of ["nw", "ne", "sw", "se", "rotate"]) {
  const handle = document.createElement("span");
  handle.dataset.grip = name;
  handle.title = name === "rotate" ? "回転" : "縦横比を保って拡大・縮小";
  if (name === "rotate") handle.innerHTML = icon(RotateCw);
  frame.append(handle);
}
function selection() {
  if (!w || mode !== "move" || !l()?.show || l().lock) return;
  return l().items.find((i) => i.kind === "photo");
}
function bounds(o: Item) {
  const [[x, y], [u, v]] = o.pts;
  return {
    cx: (x + u) / 2,
    cy: (y + v) / 2,
    width: u - x,
    height: v - y,
    angle: o.angle ?? 0,
  };
}
const degrees = field("degrees");
// A fixed grip remains accessible even if the photo corners are off screen.
const spin = field("spinPhoto");
spin.onkeydown = (e) => {
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    rotate(e.key === "ArrowLeft" ? -1 : 1);
  }
};
spin.onpointerdown = (e) => {
  const item = selection();
  if (!item || gesture || e.button !== 0) return;
  e.preventDefault();
  spin.setPointerCapture(e.pointerId);
  gesture = {
    item,
    draft: item,
    origin: [e.clientX, e.clientY, 1],
    grip: "spin",
    pointer: e.pointerId,
  };
};
spin.onpointermove = (e) => {
  if (gesture?.pointer === e.pointerId) adjustPhoto([e.clientX, e.clientY, 1]);
};
spin.onpointerup = (e) => {
  if (gesture?.pointer === e.pointerId) {
    if (gesture.item === gesture.draft)
      toast("「回転」を押したまま左右にドラッグしてください");
    finishPhoto(true);
  }
};
spin.onpointercancel = spin.onlostpointercapture = (e) => {
  if (gesture?.pointer === e.pointerId) finishPhoto();
};
function wrap(value: number) {
  const n = Math.round(value * 10);
  return ((((n % 3600) + 5400) % 3600) - 1800) / 10;
}
function rotate(delta?: number) {
  const item = selection();
  if (!item || gesture) return;
  const current = ((item.angle ?? 0) * 180) / Math.PI;
  const value =
    delta === undefined
      ? degrees.valueAsNumber
      : delta === 0
        ? 0
        : current + delta;
  if (!Number.isFinite(value) || Math.abs(value) > 360000) {
    show();
    return;
  }
  const angle = (wrap(value) * Math.PI) / 180;
  if (angle === (item.angle ?? 0)) {
    show();
    return;
  }
  change(() => {
    item.angle = angle;
  });
}
click("angleLeft", () => rotate(-1));
click("angleRight", () => rotate(1));
click("angleReset", () => rotate(0));
degrees.onchange = () => rotate();
degrees.onblur = () => {
  const o = selection();
  if (o) degrees.value = String(wrap(((o.angle ?? 0) * 180) / Math.PI));
};
degrees.onkeydown = (e) => {
  e.stopPropagation();
  if (e.key === "Enter") degrees.blur();
  if (e.key === "Escape") {
    const o = selection();
    if (o) degrees.value = String(wrap(((o.angle ?? 0) * 180) / Math.PI));
    degrees.blur();
  }
};
function show(o = selection()) {
  field("angleBar").hidden = !o;
  if (o && document.activeElement !== degrees)
    degrees.value = String(wrap(((o.angle ?? 0) * 180) / Math.PI));
  frame.hidden = !o;
  if (!o) return;
  const r = art.getBoundingClientRect(),
    s = stage.getBoundingClientRect();
  const { cx, cy, width, height, angle } = bounds(o);
  Object.assign(frame.style, {
    left: r.left - s.left + cx * zoom + "px",
    top: r.top - s.top + cy * zoom + "px",
    width: width * zoom + "px",
    height: height * zoom + "px",
    transform: `translate(-50%,-50%) rotate(${angle}rad)`,
  });
  frame.classList.toggle("compact", Math.min(width, height) * zoom < 88);
}
let gesture:
  | { item: Item; draft: Item; origin: Pt; grip: string; pointer?: number }
  | undefined;
let raf = 0;
export function finishPhoto(commit = false) {
  const g = gesture;
  if (!g) return false;
  gesture = undefined;
  cancelAnimationFrame(raf);
  raf = 0;
  if (selection() === g.item) {
    if (commit && g.draft !== g.item)
      change(() => Object.assign(g.item, g.draft));
    else {
      layerDraw(a, l());
      paint();
      show();
    }
  }
  return true;
}
stage.addEventListener("photoLayout", () => {
  finishPhoto();
  show();
});
export function beginPhoto(e: PointerEvent, origin: Pt) {
  const item = selection();
  if (gesture) {
    finishPhoto();
    return true;
  }
  if (!item || e.button !== 0) return false;
  const grip = (e.target as HTMLElement).closest<HTMLElement>("[data-grip]")
    ?.dataset.grip;
  if (
    !grip &&
    (e.target !== art ||
      [...l().items].reverse().find((i) => hit(i, origin[0], origin[1])) !==
        item)
  )
    return false;
  gesture = { item, draft: item, origin, grip: grip || "move" };
  return true;
}
export function adjustPhoto([x, y]: Pt) {
  if (!gesture) return false;
  const {
    item,
    origin: [u, v],
    grip,
  } = gesture;
  const { cx, cy, width, height, angle } = bounds(item);
  let mx = cx,
    my = cy,
    r = 1,
    t = angle;
  if (grip === "spin") {
    t += ((x - u) * Math.PI) / 360;
  } else if (grip === "move") {
    mx += x - u;
    my += y - v;
  } else if (grip === "rotate") {
    t += Math.atan2(y - cy, x - cx) - Math.atan2(v - cy, u - cx);
  } else {
    // Project motion onto the rotated diagonal, keeping the opposite corner fixed.
    const dx = grip.endsWith("e") ? width : -width,
      dy = grip.startsWith("s") ? height : -height;
    const ax = dx * Math.cos(angle) - dy * Math.sin(angle),
      ay = dx * Math.sin(angle) + dy * Math.cos(angle);
    const min = Math.min(1, 64 / (zoom * Math.max(width, height)));
    const max = Math.max(1, (3 * Math.max(w.w, w.h)) / Math.max(width, height));
    r = Math.max(
      min,
      Math.min(max, 1 + ((x - u) * ax + (y - v) * ay) / (ax * ax + ay * ay)),
    );
    mx += (ax * (r - 1)) / 2;
    my += (ay * (r - 1)) / 2;
  }
  mx = Math.max(0, Math.min(w.w, mx));
  my = Math.max(0, Math.min(w.h, my));
  gesture.draft = {
    ...item,
    angle: t,
    pts: [
      [mx - (width * r) / 2, my - (height * r) / 2, 1],
      [mx + (width * r) / 2, my + (height * r) / 2, 1],
    ],
  };
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!gesture || selection() !== item) return;
      const draft = gesture.draft;
      layerDraw(a, {
        ...l(),
        items: l().items.map((i) => (i === item ? draft : i)),
      });
      paint();
      show(draft);
    });
  return true;
}
