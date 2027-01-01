import { snapshot } from "./history";
import { tr } from "./i18n";
import { previewDialog } from "./preview";
import { base, active } from "./canvas";
import { beginPhoto, adjustPhoto, finishPhoto } from "./photoTransform";
import { Item, Pt, Page } from "./model";
import { hit, layerDraw, localFill, paintPhoto } from "./paint";
import { field, esc, toast, panel } from "./ui";
import { art, c, stage, w, pi, p, l } from "./session";
import { zoom, panBy, scale } from "./viewport";
import { brush, shape, color, mode, tint, tool } from "./tools";
import { change, paint, record, refresh, a } from "./canvas";

export let current: Item | undefined,
  origin: Pt,
  prior: Page | undefined,
  moved: Pt[],
  pan = false,
  frame = 0,
  distance = 0;
const touches = new Map<number, PointerEvent>();
function coords(e: PointerEvent): Pt {
  const rect = art.getBoundingClientRect();
  return [
    (e.clientX - rect.x) / zoom,
    (e.clientY - rect.y) / zoom,
    e.pointerType === "pen" ? e.pressure : -1,
  ];
}
function cancel() {
  finishPhoto();
  cancelAnimationFrame(frame);
  frame = 0;
  if (prior) w.pages[pi] = prior;
  prior = undefined;
  pan = false;
  current = undefined;
  refresh();
}
stage.onpointerdown = (e) => {
  if (!w) return;
  panel();
  touches.set(e.pointerId, e);
  stage.setPointerCapture(e.pointerId);
  if (touches.size > 1) {
    cancel();
    distance = 0;
    return;
  }
  origin = coords(e);
  if (beginPhoto(e, origin)) {
    e.preventDefault();
    return;
  }
  const [x, y] = origin;
  if (mode === "hand" || e.button === 1 || e.target !== art) {
    pan = true;
    return;
  }
  if (mode === "picker") {
    tint(
      "#" +
        Array.from(c.getImageData(x, y, 1, 1).data.slice(0, 3))
          .map((n) => n.toString(16).padStart(2, "0"))
          .join(""),
    );
    tool("brush");
    return;
  }
  if (!l().show || l().lock)
    return toast("表示中の、ロックされていないレイヤーを選んでください");
  const o: Item = {
    kind: mode === "brush" ? brush : mode === "shape" ? shape : mode,
    pts: [origin],
    size: +field("size").value,
    color,
    alpha: +field("alpha").value / 100,
  };
  const target = () => [...l().items].reverse().find((t) => hit(t, x, y));
  if (mode === "text") {
    const t = target(),
      prev = t?.kind === "text" ? t : null;
    const layer = l();
    previewDialog(
      "文字を入力",
      `<textarea aria-label="${tr("文字")}" id="words" rows="4" placeholder="${tr("文字を入力")}">${esc(prev?.text || "")}</textarea>
      <div class="textSettings"><label for="font">${tr("文字サイズ")}<output id="fontOut">${prev?.size ?? 48}</output></label>
      <label>${tr("色")}<input type="color" id="textColor" value="${prev?.color ?? color}"></label></div>
      <input type="range" id="font" min="8" max="240" value="${prev?.size ?? 48}">`,
      base,
      active,
      () => {
        const text = field("words").value;
        const item = {
          ...(prev ?? o),
          text,
          size: +field("font").value,
          color: field("textColor").value,
        };
        const items = prev
          ? layer.items.flatMap((i) =>
              i === prev ? (text ? [item] : []) : [i],
            )
          : text
            ? [...layer.items, item]
            : layer.items;
        return { ...layer, items };
      },
      (next) => {
        if (next.items !== layer.items)
          change(() => {
            layer.items = next.items;
          });
      },
      true,
    );
    return;
  }
  if (mode === "fill") {
    const photo = l().items.find((i) => i.kind === "photo");
    if (photo) {
      const seed = localFill(photo, o);
      if (!seed) return toast("写真の内側を選んでください");
      change(() => paintPhoto(photo, seed));
    } else change(() => l().items.push(o));
    return;
  }
  if (mode === "move") {
    const t = target();
    if (!t) return toast("選択中のレイヤーの線や写真をドラッグしてください");
    prior = snapshot(p());
    current = t;
    moved = t.pts;
    return;
  }
  current = o;
  paint(o);
};
stage.onpointermove = (e) => {
  const last = touches.get(e.pointerId);
  if (!last) return;
  touches.set(e.pointerId, e);
  if (touches.size > 1) {
    const [one, two] = [...touches.values()],
      d = Math.hypot(one.clientX - two.clientX, one.clientY - two.clientY);
    if (distance) scale(d / distance);
    distance = d;
    return;
  }
  if (adjustPhoto(coords(e))) return;
  if (pan) {
    panBy(e.clientX - last.clientX, e.clientY - last.clientY);
    return;
  }
  if (!current) return;
  const pt = coords(e);
  if (prior)
    current.pts = moved.map(([x, y, q]) => [
      x + pt[0] - origin[0],
      y + pt[1] - origin[1],
      q,
    ]);
  else if (mode === "shape") current.pts[1] = pt;
  else current.pts.push(pt);
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (prior) layerDraw(a, l());
      paint(prior ? undefined : current);
    });
};
stage.onpointercancel = (e) => {
  touches.delete(e.pointerId);
  cancel();
};
stage.onpointerup = (e) => {
  touches.delete(e.pointerId);
  pan = false;
  cancelAnimationFrame(frame);
  frame = 0;
  if (finishPhoto(true)) return;
  const o = current;
  current = undefined;
  if (!o) return;
  if (prior) {
    const b = prior;
    prior = undefined;
    record(b);
  } else change(() => l().items.push(o));
};
