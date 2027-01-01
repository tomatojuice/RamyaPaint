import { tr } from "./i18n";
export type Pt = [number, number, number];
export type PhotoFill = { u: number; v: number; color: string; alpha: number };
export type Item = {
  fills?: PhotoFill[];
  kind: string;
  pts: Pt[];
  color: string;
  size: number;
  alpha: number;
  text?: string;
  assetId?: string;
  angle?: number;
  brightness?: number;
  sat?: number;
  seed?: number;
};
export type Layer = {
  role?: "markup";
  defaultLabel?: string;
  name: string;
  show: boolean;
  lock: boolean;
  opacity: number;
  blend: GlobalCompositeOperation;
  items: Item[];
};
export type Page = { id: string; layers: Layer[]; paper: string };
export type Work = {
  format: 2;
  id: string;
  title: string;
  book: string;
  tags: string;
  star: boolean;
  w: number;
  h: number;
  pages: Page[];
  note: any;
  plain: string;
  thumb: string;
  updated: number;
};
export const uid = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
export const layer = (name: string, items: Item[] = []): Layer => ({
  name,
  show: true,
  lock: false,
  opacity: 1,
  blend: "source-over",
  items,
});
// Keep the saved name as a fallback for older readers. Only generated labels change language.
function label(key: string) {
  return key.startsWith("レイヤー ") ? tr("レイヤー") + key.slice(4) : tr(key);
}
export const namedLayer = (key: string, items: Item[] = []) => ({
  ...layer(label(key), items),
  defaultLabel: key,
});
export function layerTitle(v: Layer) {
  return typeof v.defaultLabel === "string" ? label(v.defaultLabel) : v.name;
}
export const page = (paper = "白紙"): Page => ({
  id: uid(),
  paper,
  layers: [namedLayer("レイヤー 1")],
});
export function work(
  title = tr("新しい作品"),
  w = 1600,
  h = 1200,
  paper = "白紙",
): Work {
  return {
    format: 2,
    id: uid(),
    title,
    w,
    h,
    pages: [page(paper)],
    book: "",
    tags: "",
    star: false,
    note: null,
    plain: "",
    thumb: "",
    updated: Date.now(),
  };
}
export function demo() {
  const d = work(tr("春の夕凪"));
  d.tags = tr("春 風景");
  d.book = tr("スケッチ");
  d.pages[0].layers = ["夕焼けの空", "山と湖", "帆船", "桜"].map((name, i) => ({
    ...namedLayer(name, [
      {
        kind: "scene",
        pts: [[0, 0, 1]],
        seed: i,
        color: "#000000",
        size: 1,
        alpha: 1,
      },
    ]),
    lock: true,
  }));
  d.pages[0].layers.push(namedLayer("スケッチ"));
  return d;
}
