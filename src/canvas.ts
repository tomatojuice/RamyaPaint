import { tr } from "./i18n";
import { previewDialog } from "./preview";
import {
  Eye,
  EyeOff,
  Lock,
  Ellipsis,
  Copy,
  ArrowUp,
  ArrowDown,
  Trash2,
} from "lucide";
import { namedLayer, layerTitle, Item, Page } from "./model";
import { draw, surface, layerDraw, composite, paper, thumb } from "./paint";
import {
  $,
  field,
  icon,
  btn,
  esc,
  click,
  slider,
  modal,
  toast,
  panel,
} from "./ui";
import { art, c, w, pi, cursor, p, l } from "./session";
import { dirty } from "./autosave";

import { snapshot, stacks, stack, remember, replay } from "./history";
import { activate } from "./paint";
let previews: () => void;
export function initCanvas(updatePreviews: () => void) {
  previews = updatePreviews;
}
export function resetHistory() {
  stacks.clear();
}
export function resizeCanvas() {
  for (const canvas of [art, base, scratch, active]) {
    canvas.width = w.w;
    canvas.height = w.h;
  }
}
export const base = surface(1, 1),
  scratch = surface(1, 1),
  active = surface(1, 1);
export const bg = base.getContext("2d")!,
  a = active.getContext("2d")!,
  s = scratch.getContext("2d")!;
export function refresh() {
  bg.clearRect(0, 0, w.w, w.h);
  paper(bg, p().paper, w.w, w.h);
  const rows = $("#rows");
  rows.innerHTML = "";
  p().layers.forEach((v, i) => {
    layerDraw(i === cursor.layer ? a : s, v);
    if (i < cursor.layer) composite(bg, scratch, v);
    const row = document.createElement("div");
    row.className = i === cursor.layer ? "row active" : "row";
    row.innerHTML = `${btn("eye" + i, v.show ? Eye : EyeOff, "表示切替")}<img src="${thumb(i === cursor.layer ? active : scratch, 94)}"><b>${esc(layerTitle(v))}</b>${v.lock ? icon(Lock) : ""}${btn("more" + i, Ellipsis, "レイヤー設定")}`;
    rows.prepend(row);
    row.onclick = () => {
      cursor.layer = i;
      refresh();
      panel();
    };
    click("eye" + i, () => change(() => (v.show = !v.show)));
    click("more" + i, () => {
      cursor.layer = i;
      refresh();
      layerOptions();
    });
    row
      .querySelectorAll("button")
      .forEach((b) => b.addEventListener("click", (e) => e.stopPropagation()));
  });
  paint();
  $("#count").textContent = pi + 1 + " / " + w.pages.length;
  field("undo").disabled = !stack(p()).undo.length;
  field("redo").disabled = !stack(p()).redo.length;
  field("prev").disabled = !pi;
  field("next").disabled = pi === w.pages.length - 1;
  previews();
  document.getElementById("stage")!.dispatchEvent(new Event("photoLayout"));
}
export function paint(o?: Item) {
  c.clearRect(0, 0, w.w, w.h);
  c.drawImage(base, 0, 0);
  if (o) {
    s.clearRect(0, 0, w.w, w.h);
    s.drawImage(active, 0, 0);
    draw(s, o);
  }
  composite(c, o ? scratch : active, l());
  for (const v of p().layers.slice(cursor.layer + 1))
    if (v.show) {
      layerDraw(s, v);
      composite(c, scratch, v);
    }
}
export function record(before: Page) {
  remember(before, p());
  refresh();
  dirty();
}
export function change(fn: () => void) {
  const before = snapshot(p());
  fn();
  record(before);
}
async function history(d: 0 | 1) {
  if (document.body.inert) return;
  const { undo, redo } = stack(p()),
    from = d ? redo : undo,
    to = d ? undo : redo;
  if (!from.length) return;
  const next = replay(p(), from[from.length - 1], d);
  document.body.inert = true;
  try {
    await activate(next);
    to.push(from.pop()!);
    w.pages[pi] = next;
    cursor.layer = Math.min(cursor.layer, p().layers.length - 1);
    refresh();
    dirty();
  } catch {
    toast("不明な画像です");
  } finally {
    document.body.inert = false;
  }
}
click("undo", () => history(0));
click("redo", () => history(1));
click("add", () => {
  if (p().layers.length >= 40) return toast("上限は40枚です");
  change(() =>
    p().layers.splice(
      ++cursor.layer,
      0,
      namedLayer("レイヤー " + (p().layers.length + 1)),
    ),
  );
});
function layerOptions() {
  const v = l(),
    im = v.items.find((o) => o.kind === "photo");
  panel();
  const draft = previewDialog(
    "レイヤー設定",
    `<input id="name" value="${esc(layerTitle(v))}"><label>${tr("合成モード")}</label><select id="blend">${[
      "通常",
      "乗算",
      "スクリーン",
      "オーバーレイ",
      "比較（暗）",
      "比較（明）",
    ]
      .map((name, i) => {
        const key = [
          "source-over",
          "multiply",
          "screen",
          "overlay",
          "darken",
          "lighten",
        ][i];
        return `<option value="${key}" ${key === v.blend ? "selected" : ""}>${tr(name)}</option>`;
      })
      .join("")}</select>
 ${slider("opacity", "不透明度 %", 100, Math.round(v.opacity * 100))}
 <label><input type=checkbox id="lock" ${v.lock ? "checked" : ""}> ${tr("編集をロック")}</label>
 ${im ? slider("scale", "写真の倍率 %", 300, 100, 10) + slider("rotation", "写真の角度 °", 180, Math.round((Math.atan2(Math.sin(im.angle ?? 0), Math.cos(im.angle ?? 0)) * 1800) / Math.PI) / 10, -180) + ("filter" in c ? slider("light", "明るさ", 200, im.brightness ?? 100) + slider("sat", "彩度", 200, im.sat ?? 100) : "") : ""}
 <div class="bar">${btn("up", ArrowUp, "上へ")}${btn("down", ArrowDown, "下へ")}${btn("dup", Copy, "複製")}${btn("remove", Trash2, "削除")}</div>`,
    base,
    active,
    () => {
      const next = {
        ...v,
        ...(field("name").value && field("name").value !== layerTitle(v)
          ? { name: field("name").value, defaultLabel: undefined }
          : {}),
        lock: field("lock").checked,
        opacity: +field("opacity").value / 100,
        blend: field("blend").value as GlobalCompositeOperation,
      };
      if (im) {
        for (const key of ["scale", "rotation", "light", "sat"])
          if (field(key)) field(key).disabled = next.lock;
        if (!next.lock) {
          const [start, end] = im.pts;
          const ratio = +field("scale").value / 100;
          const photo: Item = {
            ...im,
            pts: im.pts.map(([x, y, q]) => [
              x + (x - (start[0] + end[0]) / 2) * (ratio - 1),
              y + (y - (start[1] + end[1]) / 2) * (ratio - 1),
              q,
            ]),
          };
          const rotation = field("rotation");
          if (rotation.value !== rotation.defaultValue)
            photo.angle = (+rotation.value * Math.PI) / 180;
          if (field("sat")) {
            photo.sat = +field("sat").value;
            photo.brightness = +field("light").value;
          }
          next.items = v.items.map((i) => (i === im ? photo : i));
        }
      }
      return next;
    },
    (next) => change(() => Object.assign(v, next)),
  );
  if (im) {
    const r = field("rotation");
    r.step = "0.1";
    r.value = r.defaultValue;
    r.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const list = p().layers;
  function shift(n: number) {
    change(() => {
      Object.assign(v, draft());
      list.splice((cursor.layer += n), 0, ...list.splice(cursor.layer - n, 1));
    });
    modal.close();
  }
  field("up").disabled = cursor.layer === list.length - 1;
  field("down").disabled = cursor.layer === 0;
  click("up", () => shift(1));
  click("down", () => shift(-1));
  field("dup").disabled = list.length >= 40;
  click("dup", () => {
    change(() => {
      const copy = structuredClone(draft());
      copy.name = layerTitle(copy);
      delete copy.defaultLabel;
      copy.name += " " + tr("コピー");
      list.splice(++cursor.layer, 0, copy);
    });
    modal.close();
  });
  field("remove").disabled = list.length === 1 || v.lock;
  click("remove", () => {
    change(() => {
      list.splice(cursor.layer, 1);
      cursor.layer = Math.max(0, cursor.layer - 1);
    });
    modal.close();
  });
}
