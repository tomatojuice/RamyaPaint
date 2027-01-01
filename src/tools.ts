import { bridge, native, readBinary } from "./store";
import { language } from "./i18n";
import { tr } from "./i18n";
import { writing } from "./writing";
import {
  Move,
  Hand,
  Type,
  PaintBucket,
  ImagePlus,
  Camera, FolderOpen,
  ChevronDown,
  Brush,
  Eraser,
  Shapes,
  Pipette,
} from "lucide";
import { work as makeWork, namedLayer, Item } from "./model";
import { addAsset } from "./assets";
import { draw, surface, stamps, preload } from "./paint";
import {
  $,
  field,
  icon,
  btn,
  esc,
  click,
  dialog,
  modal,
  toast,
  panel,
} from "./ui";
import { art, w, cursor, p } from "./session";
import { change, refresh } from "./canvas";

const tools: any = {
  brush: [Brush, "ブラシ"],
  erase: [Eraser, "消しゴム"],
  picker: [Pipette, "スポイト"],
  fill: [PaintBucket, "塗りつぶし"],
  shape: [Shapes, "図形"],
  text: [Type, "文字"],
  move: [Move, "移動"],
  photo: [ImagePlus, "写真"],
  hand: [Hand, "手のひら"],
};
const brushesMap: Record<string, string> = {
  pen: "筆圧ペン",
  ...writing,
  ink: "丸ペン",
  marker: "蛍光ペン",
  glow: "ネオン",
  chalk: "チョーク",
  heart: "ハート",
  hude: "かすれ筆",
  spray: "スプレー",
  spread: "しぶき",
  star: "星",
};
const shapes = {
  line: "直線",
  arrow: "矢印",
  oval: "楕円",
  rect: "四角形",
  block: "塗り四角",
};
export let mode = "brush",
  brush = "pen",
  shape = "arrow",
  color = "#ed5079",
  hue = 0,
  sat = 0,
  value = 0;
let sampleFrame = 0;
function sample() {
  const view = $("#brushSample") as HTMLCanvasElement;
  view.hidden = mode !== "brush";
  if (view.hidden || sampleFrame) return;
  sampleFrame = requestAnimationFrame(() => {
    sampleFrame = 0;
    const ctx = view.getContext("2d")!;
    ctx.clearRect(0, 0, view.width, view.height);
    const size = +field("size").value;
    ctx.save();
    const scale = Math.min(2, 64 / size);
    ctx.scale(scale, scale);
    draw(ctx, {
      kind: brush,
      color,
      alpha: +field("alpha").value / 100,
      size,
      pts: Array.from({ length: 65 }, (_, i) => [
        (48 + i * 6) / scale,
        (48 + Math.sin((i * Math.PI) / 32) * 10) / scale,
        -1,
      ]),
    });
    ctx.restore();
  });
}
export function tint(hex: string, convert = true) {
  color = hex;
  sample();
  field("color").value = hex;
  $("#hex").textContent = hex.toUpperCase();
  if (convert) {
    const [r, g, b] = hex
        .slice(1)
        .match(/../g)!
        .map((x) => parseInt(x, 16) / 255),
      m = Math.max(r, g, b),
      d = m - Math.min(r, g, b);
    value = m;
    sat = m ? d / m : 0;
    if (d)
      hue =
        ((m === r ? (g - b) / d : m === g ? 2 + (b - r) / d : 4 + (r - g) / d) *
          60 +
          360) %
        360;
  }
  field("hue").value = String(hue);
  $("#sv").style.backgroundColor = `hsl(${hue} 100% 50%)`;
  $("u").style.left = sat * 100 + "%";
  $("u").style.top = (1 - value) * 100 + "%";
  document.body.style.setProperty("--ink", hex);
}
function hsv() {
  tint(
    "#" +
      [5, 3, 1]
        .map((n) => {
          const k = (n + hue / 60) % 6;
          return Math.round(
            255 * value * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1))),
          )
            .toString(16)
            .padStart(2, "0");
        })
        .join(""),
    false,
  );
}
$("#sv").onpointerdown = (e) => {
  $("#sv").setPointerCapture(e.pointerId);
  point(e);
};
function point(e: PointerEvent) {
  const r = $("#sv").getBoundingClientRect(),
    clamp = (n: number) => Math.max(0, Math.min(1, n));
  sat = clamp((e.clientX - r.x) / r.width);
  value = 1 - clamp((e.clientY - r.y) / r.height);
  hsv();
}
$("#sv").onpointermove = (e) => {
  if ($("#sv").hasPointerCapture(e.pointerId)) point(e);
};
field("hue").oninput = () => {
  hue = +field("hue").value;
  hsv();
};
field("color").oninput = () => tint(field("color").value);
for (const col of [
  "#282338",
  "#ffffff",
  "#ee517d",
  "#ff9259",
  "#ffcd57",
  "#49bfa6",
  "#549aec",
  "#946adb",
]) {
  const b = document.createElement("button");
  b.style.background = col;
  b.title = col;
  b.onclick = () => tint(col);
  $("#palette").append(b);
}
tint(color);
function range() {
  sample();
  for (const k of ["size", "alpha"])
    $("#" + k + "Out").textContent =
      field(k).value + (k === "alpha" ? "%" : " px");
}
field("size").oninput = field("alpha").oninput = range;
range();
export function tool(k: string) {
  panel();
  if (k === "photo") {
    photoMenu();
    return;
  }
  const layers = w ? p().layers : [],
    here = layers[cursor.layer],
    below = layers[cursor.layer - 1],
    above = layers[cursor.layer + 1];
  const oldLayer = cursor.layer;
  if (
    (k === "move" || k === "fill") &&
    here?.show &&
    !here.lock &&
    (here?.role === "markup" || (!here?.role && here?.name === "書き込み")) &&
    !here.items.length &&
    below?.show &&
    !below.lock &&
    below.items.some((i) => i.kind === "photo")
  )
    cursor.layer--;
  if (
    ["brush", "erase", "shape", "text"].includes(k) &&
    here?.items.some((i) => i.kind === "photo") &&
    (above?.role === "markup" || (!above?.role && above?.name === "書き込み"))
  )
    cursor.layer++;
  mode = k;
  sample();
  if (oldLayer !== cursor.layer) refresh();
  document.getElementById("stage")!.dispatchEvent(new Event("photoLayout"));
  for (const id of Object.keys(tools))
    $("#" + id).classList.toggle("active", id === mode);
  updateTool();
}
export function updateTool() {
  const k = mode;
  $("#pick").innerHTML =
    icon(tools[k][0]) +
    esc(
      tr(
        k === "brush"
          ? brushesMap[brush]
          : k === "shape"
            ? (shapes as any)[shape]
            : tools[k][1],
      ),
    ) +
    "<i></i>" +
    icon(ChevronDown);
  art.style.cursor =
    k === "hand" ? "grab" : k === "move" ? "move" : "crosshair";
}
const widths = new Map<string, string>();
function choose(k: string) {
  const opts = k === "shape" ? shapes : brushesMap;
  dialog(
    tools[k][1],
    '<div class="grid">' +
      Object.entries(opts)
        .map(
          ([id, name]) =>
            `<button id="opt${id}"><canvas width="130" height="42"></canvas>${tr(name)}</button>`,
        )
        .join("") +
      "</div>",
  );
  for (const id of Object.keys(opts)) {
    const ctx = ($("#opt" + id + " canvas") as HTMLCanvasElement).getContext(
      "2d",
    )!;
    draw(ctx, {
      kind: id,
      pts:
        k === "shape"
          ? [
              [24, 10, -1],
              [106, 32, -1],
            ]
          : Array.from({ length: 35 }, (_, i) => [
              14 + i * 3,
              21 + Math.sin(i * 0.18) * 7,
              -1,
            ]),
      size: k === "shape" ? 3 : stamps.includes(id) ? 21 : 10,
      color: "#54395c",
      alpha: 1,
    });
    click("opt" + id, () => {
      if (k === "shape") shape = id;
      else {
        const size = field("size");
        widths.set(brush, size.value);
        size.value =
          widths.get(id) ??
          (stamps.includes(id)
            ? "65"
            : stamps.includes(brush)
              ? "16"
              : size.value);
        brush = id;
      }
      range();
      tool(k);
      modal.close();
    });
  }
}
for (const k of Object.keys(tools))
  click(k, () =>
    k === "shape" || (k === "brush" && mode === k) ? choose(k) : tool(k),
  );
click("pick", () => choose(mode === "shape" ? "shape" : "brush"));
click("drop", () => tool("picker"));
const photoText = {
  ja: ["ファイル", "設定でカメラへのアクセスを許可してください"],
  en: ["Files", "Allow camera access in Settings"],
  "zh-CN": ["文件","请在设置中允许使用相机"],
  ko: ["파일", "설정에서 카메라 접근을 허용하세요"],
  es: ["Archivos", "Permite el acceso a la cámara en Ajustes"],
  "pt-BR": ["Arquivos", "Permita o acesso à câmera nas configurações"],
  hi: ["फ़ाइलें", "सेटिंग में कैमरे का ऐक्सेस दें"],
  ru: ["Файлы", "Разрешите доступ к камере в настройках"],
};
let picking = false;
async function choosePhoto(source: string) {
  if (picking) return;
  if ($("#studioHome").hidden && p().layers.length > 38) return toast("空きレイヤーが2枚必要です");
  const work = w, page = p();
  picking = true;
  try {
    const info = await bridge("pickPhoto",source);
    if (!info) return;
    try {
      const {size,type} = JSON.parse(info);
      const bytes = await readBinary("photo",size);
      if (work === w && page === p()) await insertPhoto(new Blob([bytes],{type}));
    } finally {
      await bridge("releasePhoto");
    }
  } catch (err) {
    toast(err instanceof Error && err.message === "cameraDenied"
      ? photoText[language][1] : "ファイルエラー");
  } finally {
    picking = false;
  }
}
export function photoMenu() {
  dialog(
    "写真を追加",
    `<div class="bar">${btn("cam", Camera, "撮影", true)}${btn("album", ImagePlus, "写真を選ぶ", true)}${native ? btn("files",FolderOpen,photoText[language][0],true) : ""}</div><p>${tr("写真と、その上に描ける透明レイヤーを追加します。")}</p>`,
  );
  for (const id of native ? ["cam", "album", "files"] : ["cam", "album"])
    click(id, () => {
      modal.close();
      if (native) return choosePhoto(id);
      field(id === "cam" ? "camera" : "image").click();
    });
}
for (const id of ["image", "camera"])
  field(id).onchange = async () => {
    const input = field(id),
      f = input.files?.[0];
    input.value = "";
    if (f) await insertPhoto(f);
  };
async function insertPhoto(f: Blob) {
    if ($("#studioHome").hidden && p().layers.length > 38) return toast("空きレイヤーが2枚必要です");
    const fromHome = !$("#studioHome").hidden;
    const original = w,
      originalPage = p();
    const im = new Image();
    im.src = URL.createObjectURL(f);
    try {
      await im.decode();
    } finally {
      URL.revokeObjectURL(im.src);
    }
    const r = Math.min(1, 2400 / Math.max(im.width, im.height)),
      tmp = surface(Math.max(1, im.width * r), Math.max(1, im.height * r));
    tmp.getContext("2d")!.drawImage(im, 0, 0, tmp.width, tmp.height);

    const blob = await new Promise<Blob>((ok, fail) =>
      tmp.toBlob(
        (b) => (b ? ok(b) : fail(Error("画像形式が異なります"))),
        f.type === "image/png" ? "image/png" : "image/jpeg",
        0.92,
      ),
    );
    const assetId = await addAsset(blob);
    if (w !== original || p() !== originalPage) return;
    if (fromHome) {
      if ($("#studioHome").hidden) return;
      const width=Math.max(64,tmp.width),height=Math.max(64,tmp.height);
      const doc=makeWork(tr("写真"),width,height);
      const x=(width-tmp.width)/2,y=(height-tmp.height)/2;
      doc.pages[0].layers=[namedLayer("写真",[{kind:"photo",assetId,pts:[[x,y,1],[width-x,height-y,1]],alpha:1,size:1,color}]),
        {...namedLayer("書き込み"),role:"markup"}];
      const {openEditor}=await import("./gallery");
      await openEditor(doc);
      return;
    }
    const z = Math.min(w.w / im.width, w.h / im.height),
      x = (w.w - im.width * z) / 2,
      y = (w.h - im.height * z) / 2;
    const item: Item = {
      kind: "photo",
      assetId,
      pts: [
        [x, y, 1],
        [w.w - x, w.h - y, 1],
      ],
      alpha: 1,
      size: 1,
      color,
    };
    await preload(assetId);
    if (w !== original || p() !== originalPage) return;
    change(() => {
      p().layers.push(namedLayer("写真", [item]), {
        ...namedLayer("書き込み"),
        role: "markup",
      });
      cursor.layer = p().layers.length - 1;
    });
    tool("brush");
    toast("十字矢印で写真を移動・拡大縮小・回転できます");
  }
