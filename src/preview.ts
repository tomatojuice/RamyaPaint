import { tr } from "./i18n";
import type { Layer } from "./model";
import { surface, layerDraw, composite, draw } from "./paint";
import { modal, dialog, field } from "./ui";
import { w, p, cursor, l } from "./session";

export function previewDialog(
  title: string,
  html: string,
  lower: HTMLCanvasElement,
  active: HTMLCanvasElement,
  draft: () => Layer,
  commit: (layer: Layer) => void,
  editingText = false,
) {
  const original = l();
  const factor = Math.min(1, 1440 / Math.max(w.w, w.h));
  const width = Math.max(1, Math.round(w.w * factor)),
    height = Math.max(1, Math.round(w.h * factor));
  const working = surface(width, height),
    ctx = working.getContext("2d")!;
  const upper = p()
    .layers.slice(cursor.layer + 1)
    .filter((layer) => layer.show);
  const full = surface(1, 1);
  function raster(layer: Layer) {
    if (layer.items.some((item) => item.kind === "fill")) {
      if (full.width !== w.w || full.height !== w.h) {
        full.width = w.w;
        full.height = w.h;
      }
      layerDraw(full.getContext("2d")!, layer);
      ctx.drawImage(full, 0, 0, width, height);
    } else {
      ctx.save();
      ctx.scale(width / w.w, height / w.h);
      layerDraw(ctx, layer);
      ctx.restore();
    }
  }
  const top = surface(width, height),
    tc = top.getContext("2d")!;
  const flatten = upper.every((layer) => layer.blend === "source-over");
  if (flatten)
    for (const layer of upper) {
      ctx.clearRect(0, 0, width, height);
      raster(layer);
      composite(tc, working, layer);
    }
  dialog(
    title,
    `<div class="previewArea"><canvas id="liveCanvas" width="${width}" height="${height}" aria-label="${tr("仕上がりプレビュー")}"></canvas></div>
 <div class="previewFields">${html}</div>`,
    () => commit(draft()),
  );
  const view = modal.querySelector<HTMLCanvasElement>("#liveCanvas")!,
    out = view.getContext("2d")!;
  const fields = modal.querySelector<HTMLElement>(".previewFields")!;
  const header = modal.querySelector("h2")!;
  header.append(field("ok"));
  modal.scrollTop = 0;
  const controller = new AbortController(),
    opts = { signal: controller.signal };
  let frame = 0,
    last = -Infinity;
  function renderAt(time: number) {
    if (time - last < 15) {
      frame = requestAnimationFrame(renderAt);
      return;
    }
    last = time;
    paint();
  }
  function paint() {
    frame = 0;
    if (!modal.open || !view.isConnected) return;
    const layer = draft();
    out.clearRect(0, 0, width, height);
    out.drawImage(lower, 0, 0, width, height);
    ctx.clearRect(0, 0, width, height);
    if (layer.items === original.items)
      ctx.drawImage(active, 0, 0, width, height);
    else if (editingText && layer.items.length === original.items.length + 1) {
      ctx.drawImage(active, 0, 0, width, height);
      ctx.save();
      ctx.scale(width / w.w, height / w.h);
      draw(ctx, layer.items.at(-1)!);
      ctx.restore();
    } else raster(layer);
    composite(out, working, layer);
    if (flatten) out.drawImage(top, 0, 0);
    else
      for (const other of upper) {
        ctx.clearRect(0, 0, width, height);
        raster(other);
        composite(out, working, other);
      }
  }
  function schedule() {
    for (const input of fields.querySelectorAll<HTMLInputElement>(
      "input[type=range]",
    )) {
      const label = fields.querySelector("#" + input.id + "Out");
      if (label) label.textContent = input.value;
    }
    if (!frame) frame = requestAnimationFrame(renderAt);
  }
  fields.addEventListener("input", schedule, opts);
  fields.addEventListener("change", schedule, opts);
  function resize() {
    const v = window.visualViewport;
    if (!v) return;
    modal.style.setProperty("--visible-height", v.height + "px");
    modal.style.setProperty("--visible-top", v.offsetTop + "px");
  }
  resize();
  window.visualViewport?.addEventListener("resize", resize, opts);
  window.visualViewport?.addEventListener("scroll", resize, opts);
  modal.addEventListener(
    "close",
    () => {
      controller.abort();
      cancelAnimationFrame(frame);
      for (const canvas of [working, top, full, view]) canvas.width = 0;
      if (view.isConnected) {
        modal.style.removeProperty("--visible-height");
        modal.style.removeProperty("--visible-top");
        view.parentElement?.remove();
      }
    },
    { once: true },
  );
  paint();
  if (editingText) field("words").focus({ preventScroll: true });
  return draft;
}
