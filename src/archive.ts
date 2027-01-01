import { Zip, ZipDeflate, ZipPassThrough, unzipSync } from "fflate";
import { asset, ids, addAsset, mime, assetPattern } from "./assets";
import type { Work } from "./model";
const MB = 1024 * 1024;
export const maxSize = 256 * MB;
const invalid = () => Error("非対応の作品形式・容量です");
const json = (x: unknown) =>
  new Blob([JSON.stringify(x)], { type: "application/json" });
export function filesFor(w: Work) {
  const { note, plain, thumb, ...document } = w;
  const files = new Map<string, Blob>([
    ["document.json", json(document)],
    ["notes.json", json({ note, plain })],
  ]);
  if (thumb) {
    const [prefix, data] = thumb.split(",");
    const extension = prefix.includes("webp") ? "webp" : "png";
    files.set(
      "thumbnail." + extension,
      new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
    );
  }
  for (const key of ids(w)) files.set("assets/" + key, asset(key));
  checkFiles(files);
  return files;
}
function checkFiles(files: Map<string, Blob>) {
  let size = 0;
  if (
    !files.has("document.json") ||
    !files.has("notes.json") ||
    files.size > 1024
  )
    throw invalid();
  for (const [path, b] of files) {
    checkPath(path, b.size);
    size += b.size;
    if (size > maxSize) throw invalid();
  }
}
function checkPath(path: string, size: number) {
  if (
    !size ||
    !(
      [
        "document.json",
        "notes.json",
        "thumbnail.png",
        "thumbnail.webp",
      ].includes(path) ||
      (path.startsWith("assets/") && assetPattern.test(path.slice(7)))
    ) ||
    size > (path.endsWith(".json") ? 64 : 32) * MB
  )
    throw invalid();
}
export async function pack(w: Work) {
  const files = filesFor(w);
  const parts: Blob[] = [];
  let failure: Error | undefined,
    done = false;
  const zip = new Zip((err, data, final) => {
    if (err) failure = err;
    else parts.push(new Blob([data as Uint8Array<ArrayBuffer>]));
    done = final;
  });
  for (const [name, b] of files) {
    const entry = name.endsWith(".json")
      ? new ZipDeflate(name, { level: 2 })
      : new ZipPassThrough(name);
    zip.add(entry);
    for (let pos = 0; pos < b.size; pos += MB) {
      entry.push(
        new Uint8Array(await b.slice(pos, pos + MB).arrayBuffer()),
        pos + MB >= b.size,
      );
      if (failure) throw failure;
    }
  }
  zip.end();
  if (failure || !done) throw failure || invalid();
  return new Blob(parts, { type: "application/octet-stream" });
}
export async function unpack(data: Uint8Array) {
  if (data.length > maxSize + 2 * MB) throw invalid();
  let total = 0;
  const seen = new Set<string>();
  const entries = unzipSync(data, {
    filter: (f) => {
      checkPath(f.name, f.originalSize);
      total += f.originalSize;
      if (seen.has(f.name) || total > maxSize || seen.size >= 1024)
        throw invalid();
      seen.add(f.name);
      return true;
    },
  });
  const files = new Map(
    Object.entries(entries).map(([path, bytes]) => [
      path,
      new Blob([bytes as Uint8Array<ArrayBuffer>]),
    ]),
  );
  return fromFiles(files);
}
export async function fromFiles(files: Map<string, Blob>) {
  checkFiles(files);
  const d = JSON.parse(await files.get("document.json")!.text());
  const { note, plain } = JSON.parse(await files.get("notes.json")!.text());
  const work = validate({ ...d, thumb: "", note, plain });
  for (const key of ids(work)) {
    const body = files.get("assets/" + key);
    if (!body) throw invalid();
    await addAsset(body.slice(0, body.size, mime(key)), key);
  }
  return work;
}
function validate(d: any): Work {
  if (
    !["title", "book", "tags", "plain"].every(
      (k) => typeof d[k] === "string",
    ) ||
    !Array.isArray(d.pages)
  )
    throw Error("作品情報が不正です");
  if (d.note !== null && d.note?.type !== "doc")
    throw Error("ノートが不正です");
  if (
    d.format !== 2 ||
    ![d.w, d.h].every((n) => Number.isInteger(n) && n >= 64 && n <= 4096) ||
    d.w * d.h > 9000000 ||
    !d.pages.length ||
    d.pages.length > 100
  )
    throw Error("形式が異なります");
  for (const p of d.pages) {
    if (!p.layers.length || p.layers.length > 40)
      throw Error("レイヤー数が範囲外です");
    for (const l of p.layers)
      for (const o of l.items) {
        if (
          (o.fills !== undefined &&
            (o.kind !== "photo" ||
              !Array.isArray(o.fills) ||
              !o.fills.every(
                (s: any) =>
                  s &&
                  [s.u, s.v].every(
                    (n) => Number.isFinite(n) && n >= 0 && n < 1,
                  ) &&
                  Number.isFinite(s.alpha) &&
                  s.alpha >= 0 &&
                  s.alpha <= 1 &&
                  /^#[\da-f]{6}$/i.test(s.color),
              ))) ||
          !Array.isArray(o.pts) ||
          (o.kind === "photo" &&
            (o.pts.length !== 2 ||
              o.pts[1]?.[0] <= o.pts[0]?.[0] ||
              o.pts[1]?.[1] <= o.pts[0]?.[1] ||
              (o.angle !== undefined && !Number.isFinite(o.angle)))) ||
          !o.pts.length ||
          !o.pts.every(
            (a: any) =>
              Array.isArray(a) &&
              a.length === 3 &&
              a.every((n: number) => Number.isFinite(n) && Math.abs(n) < 32768),
          ) ||
          !(o.size >= 1 && o.size <= 512) ||
          !/^#[\da-f]{6}$/i.test(o.color)
        )
          throw Error("描画データを確認してください");
        if (
          o.src !== undefined ||
          (o.kind !== "photo" && o.assetId !== undefined)
        )
          throw Error("不明な画像です");
        if (o.kind === "photo" && !assetPattern.test(o.assetId))
          throw Error("画像形式が異なります");
      }
  }
  return d;
}
