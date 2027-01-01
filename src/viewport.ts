import { $, click } from "./ui";
import { art, stage, w } from "./session";

export let zoom = 1;
let dx = 0,
  dy = 0;
export function panBy(x: number, y: number) {
  dx += x;
  dy += y;
  transform();
}
function transform() {
  art.style.width = w.w * zoom + "px";
  art.style.height = w.h * zoom + "px";
  art.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
  $("#ratio").textContent = Math.round(zoom * 100) + "%";
  document.getElementById("stage")!.dispatchEvent(new Event("photoLayout"));
}
export function fit() {
  if (!w) return;
  dx = dy = 0;
  if (!stage.clientWidth || !stage.clientHeight) return;
  const pad = stage.clientWidth < 620 ? 24 : 48;
  const verticalPad = stage.clientHeight < 400 ? 52 : 114;
  zoom = Math.max(
    0.01,
    Math.min((stage.clientWidth - pad) / w.w, (stage.clientHeight - verticalPad) / w.h),
  );
  if (stage.clientHeight < 400) dy = -18;
  transform();
}
new ResizeObserver(fit).observe(stage);
export function scale(f: number, x = 0, y = 0) {
  const z = Math.max(0.02, Math.min(10, zoom * f));
  dx = x + ((dx - x) * z) / zoom;
  dy = y + ((dy - y) * z) / zoom;
  zoom = z;
  transform();
}
click("fit", fit);
click("ratio", fit);
click("plus", () => scale(1.25));
click("minus", () => scale(0.8));
stage.onwheel = (e) => {
  e.preventDefault();
  const r = stage.getBoundingClientRect();
  scale(
    Math.exp(-e.deltaY * 0.002),
    e.clientX - r.x - r.width / 2,
    e.clientY - r.y - r.height / 2,
  );
};
