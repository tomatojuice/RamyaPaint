import { pickPhoto } from "./importMedia";
import * as fs from "expo-file-system/legacy";
import { File } from "expo-file-system";
import * as picker from "expo-document-picker";
import * as sharing from "expo-sharing";
import { openDatabaseAsync } from "expo-sqlite";
import { fromByteArray, toByteArray } from "base64-js";

const root = fs.documentDirectory + "paint-v2/";
const valid = (name: string) => /^[a-f0-9]{64}\.(png|jpg|webp)$/.test(name);
function path(key: string) {
  if (!valid(key)) throw Error("名前を確認してください");
  return root + key;
}
const init = async () => {
  await fs.makeDirectoryAsync(root, { intermediates: true });
  const db = await openDatabaseAsync("ramyapaint-v2.db");
  await db.execAsync(`PRAGMA journal_mode=WAL;
 PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS works(id TEXT PRIMARY KEY,meta TEXT NOT NULL,updated INTEGER NOT NULL,note TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS drawings(id TEXT PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,pages TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS refs(id TEXT REFERENCES works(id) ON DELETE CASCADE,asset TEXT NOT NULL,PRIMARY KEY(id,asset));
 CREATE INDEX IF NOT EXISTS by_asset ON refs(asset);`);
  const live = new Set(
    (
      await db.getAllAsync<{ asset: string }>("SELECT DISTINCT asset FROM refs")
    ).map((r) => r.asset),
  );
  for (const name of await fs.readDirectoryAsync(root)) {
    if ((valid(name) && !live.has(name)) || name.endsWith(".part"))
      await fs.deleteAsync(root + name, { idempotent: true });
  }
  return db;
};
let ready: ReturnType<typeof init> | undefined;
type Job = { action: string; key: string; data: string };
let selected: string | undefined;
let photo: File | undefined;

export async function handle({
  action,
  key,
  data,
}: Job): Promise<string | null> {
  if (action === "pickPhoto") {
    const result = await pickPhoto(key);
    if (!result) return null;
    photo = result.file;
    return JSON.stringify({ size: photo.size, type: result.type });
  }
  if (action === "releasePhoto") {
    const previous = photo;
    photo = undefined;
    if (previous?.exists) previous.delete();
    return null;
  }
  if (action === "open") {
    const file = await picker.getDocumentAsync({
      type: "*/*", multiple: false, copyToCacheDirectory: true,
    });
    if (file.canceled) return null;
    const item = file.assets[0];
    if (!/\.rpaint$/i.test(item.name.trim())) throw Error("作品ファイルを選んでください");
    selected = item.uri;
    return String(new File(selected).size);
  }
  if (action === "read") {
    const uri = key === "selected" ? selected : key === "photo" ? photo?.uri : path(key);
    if (!uri) throw Error("不明な画像です");
    const {position, length} = JSON.parse(data);
    if (!Number.isSafeInteger(position) || position < 0 ||
        !Number.isSafeInteger(length) || length < 1 || length > 384 * 1024)
      throw Error("ファイルエラー");
    const file = new File(uri);
    if (position + length > file.size) throw Error("ファイルエラー");
    const stream = file.open();
    try {
      stream.offset = position;
      return fromByteArray(stream.readBytes(length));
    } finally {
      stream.close();
    }
  }
  const db = await (ready ??= init().catch((e) => {
    ready = undefined;
    throw e;
  }));
  if (action === "assetSize") return String(new File(path(key)).size);
  if (action === "missing") {
    const keys: string[] = JSON.parse(data);
    return JSON.stringify(keys.filter((k) => !new File(path(k)).exists));
  }
  if (action === "assetPut" || action === "share") {
    const share = action === "share";
    if (share && !/^[^/\\]+\.(rpaint|png|jpg|pdf|txt)$/.test(key))
      throw Error("名前を確認してください");
    const uri = share ? fs.cacheDirectory + key : path(key);
    const { offset, chunk, last } = JSON.parse(data);
    const tmp = new File(uri + ".part");
    if (!offset) tmp.create({ overwrite: true });
    if (tmp.size !== offset) throw Error("形式が異なります");
    const stream = tmp.open();
    try {
      stream.offset = offset;
      stream.writeBytes(toByteArray(chunk));
    } finally {
      stream.close();
    }
    if (last) {
      if (share) await fs.deleteAsync(uri, { idempotent: true });
      await fs.moveAsync({ from: tmp.uri, to: uri });
      if (share) await sharing.shareAsync(uri);
    }
    return null;
  }
  if (action === "all")
    return (
      "[" +
      (
        await db.getAllAsync<{ meta: string }>(
          "SELECT meta FROM works ORDER BY updated DESC",
        )
      )
        .map((x) => x.meta)
        .join(",") +
      "]"
    );
  if (!/^[a-f0-9-]{32,36}$/.test(key)) throw Error("作品IDが不正です");
  if (action === "get") {
    const row = await db.getFirstAsync<{
      pages: string;
      note: string;
      meta: string;
    }>(
      "SELECT meta,note,pages FROM works JOIN drawings USING(id) WHERE id=?",
      key,
    );
    if (!row) throw Error("作品情報が不正です");
    return (
      '{"meta":' +
      row.meta +
      ',"note":' +
      row.note +
      ',"pages":' +
      row.pages +
      "}"
    );
  }
  if (action !== "put" && action !== "delete") throw Error("形式が異なります");
  const { doc, expected } = JSON.parse(data);
  const old = await db.getAllAsync<{ asset: string }>(
    "SELECT asset FROM refs WHERE id=?",
    key,
  );
  await db.withTransactionAsync(async () => {
    const current = await db.getFirstAsync<{ updated: number }>(
      "SELECT updated FROM works WHERE id=?",
      key,
    );
    if (expected !== undefined && (current?.updated ?? null) !== expected)
      throw Error("SaveConflict");
    if (action === "delete") {
      await db.runAsync("DELETE FROM works WHERE id=?", key);
      return;
    }
    await db.runAsync(
      "INSERT INTO works VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET meta=excluded.meta,updated=excluded.updated,note=excluded.note",
      key,
      JSON.stringify(doc.meta),
      doc.meta.updated,
      JSON.stringify(doc.note),
    );
    if (doc.pages) {
      await db.runAsync(
        "INSERT OR REPLACE INTO drawings VALUES(?,?)",
        key,
        JSON.stringify(doc.pages),
      );
      await db.runAsync("DELETE FROM refs WHERE id=?", key);
      for (const k of doc.meta.keys) {
        if (!new File(path(k)).exists) throw Error("不明な画像です");
        await db.runAsync("INSERT INTO refs VALUES(?,?)", key, k);
      }
    }
  });
  for (const { asset } of old)
    if (!doc?.meta.keys.includes(asset)) {
      try {
        if (
          !(await db.getFirstAsync(
            "SELECT 1 FROM refs WHERE asset=? LIMIT 1",
            asset,
          ))
        )
          await fs.deleteAsync(path(asset), { idempotent: true });
      } catch {
        /* retry at startup */
      }
    }
  return null;
}
