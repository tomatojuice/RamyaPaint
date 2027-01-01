import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { Work } from "./model";

export const hash = (bytes: Uint8Array) => bytesToHex(sha256(bytes));
export const assetPattern = /^[0-9a-f]{64}\.(jpg|png|webp)$/;
export const mime = (key: string) =>
  "image/" + (key.endsWith(".jpg") ? "jpeg" : key.split(".").pop());
const assets = new Map<string, Blob>(),
  urls = new Map<string, string>();
export function asset(key: string) {
  const b = assets.get(key);
  if (!b) throw Error("不明な画像です");
  return b;
}
export function assetURL(key: string) {
  if (!urls.has(key)) urls.set(key, URL.createObjectURL(asset(key)));
  return urls.get(key)!;
}
export function ids(work: Work) {
  const keys = new Set<string>();
  for (const page of work.pages)
    for (const layer of page.layers)
      for (const item of layer.items)
        if (item.kind === "photo") {
          if (!item.assetId || !assetPattern.test(item.assetId))
            throw Error("不明な画像です");
          keys.add(item.assetId);
        }
  return Array.from(keys);
}
export function retain(work: Work) {
  const keep = new Set(ids(work));
  for (const key of assets.keys())
    if (!keep.has(key)) {
      if (urls.has(key)) URL.revokeObjectURL(urls.get(key)!);
      urls.delete(key);
      assets.delete(key);
    }
}
export async function addAsset(b: Blob, expected?: string) {
  const ext = (
    { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<
      string,
      string
    >
  )[b.type];
  if (!ext || !b.size || b.size > 32 * 1024 ** 2)
    throw Error("画像形式が異なります");
  const key = hash(new Uint8Array(await b.arrayBuffer())) + "." + ext;
  if (expected && key !== expected) throw Error("画像形式が異なります");
  assets.set(key, b);
  return key;
}
