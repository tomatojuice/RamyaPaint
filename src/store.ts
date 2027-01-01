import { asset, ids, addAsset, mime } from "./assets";
export { pack, unpack } from "./archive";
import { Work } from "./model";
export const native = (window as any).ReactNativeWebView;
const tasks = new Map<string, { resolve: Function; reject: Function }>();
(window as any).reply = (id: string, value: any, error?: string) => {
  const t = tasks.get(id);
  if (t) {
    error
      ? t.reject(error === "SaveConflict" ? new SaveConflict() : Error(error))
      : t.resolve(value);
    tasks.delete(id);
  }
};
export function bridge(action: string, key = "", data = "") {
  return new Promise<any>((resolve, reject) => {
    const id = String(Math.random());
    tasks.set(id, { resolve, reject });
    native.postMessage(JSON.stringify({ id, action, key, data }));
  });
}
export class SaveConflict extends Error {}
const stores = ["works", "pages", "notes", "assets", "refs"];
let connection: Promise<IDBDatabase> | undefined;
function open() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const q = indexedDB.open("RamyaPaint-v2", 1);
    q.onupgradeneeded = () => {
      for (const s of stores) q.result.createObjectStore(s);
    };
    q.onsuccess = () => {
      q.result.onversionchange = () => {
        q.result.close();
        connection = undefined;
      };
      resolve(q.result);
    };
    q.onerror = () => {
      connection = undefined;
      reject(q.error);
    };
  }));
}
function request<T>(q: IDBRequest<T>) {
  return new Promise<T>((ok, no) => {
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
}
export function base64(b: Blob) {
  return new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });
}
const step = 384 * 1024;
async function writeBinary(action: string, key: string, b: Blob) {
  for (let offset = 0; offset < b.size || !offset; offset += step) {
    const chunk = await base64(b.slice(offset, offset + step));
    await bridge(
      action,
      key,
      JSON.stringify({ offset, chunk, last: offset + step >= b.size }),
    );
  }
}
export async function readBinary(key: string, size: number) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > 258 * 1024 ** 2)
    throw Error("非対応の作品形式・容量です");
  const bytes = new Uint8Array(size);
  for (let position = 0; position < size; position += step) {
    const length = Math.min(step, size - position);
    const raw = atob(
      await bridge("read", key, JSON.stringify({ position, length })),
    );
    if (raw.length !== length) throw Error("形式が異なります");
    for (let i = 0; i < length; i++) bytes[position + i] = raw.charCodeAt(i);
  }
  return bytes;
}
export type Entry = Omit<Work, "pages" | "note"> & {
  keys: string[];
  pageCount: number;
};
type Payload = { meta: Entry; pages?: Work["pages"]; note: Work["note"] };
function payload(w: Work, notesOnly: boolean): Payload {
  const { pages, note, ...summary } = w;
  return structuredClone({
    meta: { ...summary, keys: ids(w), pageCount: pages.length },
    pages: notesOnly ? undefined : pages,
    note,
  });
}
export async function io(
  action: "get" | "put" | "all" | "delete",
  key = "",
  work?: Work,
  expected?: number | null,
  notesOnly = false,
): Promise<any> {
  const doc = work ? payload(work, notesOnly && expected != null) : undefined;
  if (native) {
    if (doc?.pages) {
      const missing: string[] = JSON.parse(
        await bridge("missing", key, JSON.stringify(doc.meta.keys)),
      );
      for (const k of missing) await writeBinary("assetPut", k, asset(k));
    }
    const result = JSON.parse(
      (await bridge(action, key, JSON.stringify({ doc, expected }))) || "null",
    );
    if (action !== "get") return result;
    for (const k of result.meta.keys) {
      const raw = await readBinary(k, Number(await bridge("assetSize", k)));
      await addAsset(new Blob([raw], { type: mime(k) }), k);
    }
    return combine(result);
  }
  const db = await open();
  const tx = db.transaction(
    action === "all" ? ["works"] : stores,
    action === "get" || action === "all" ? "readonly" : "readwrite",
  );
  const done = new Promise<void>((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onabort = () => no(tx.error || Error("処理に失敗しました"));
  });
  const s = (name: string) => tx.objectStore(name);
  try {
    const works = s("works");
    if (action === "all") return await request(works.getAll());
    const old: Entry = await request(works.get(key));
    if (action === "get") {
      if (!old) throw Error("作品情報が不正です");
      const [pages, note, ...blobs] = await Promise.all([
        request(s("pages").get(key)),
        request(s("notes").get(key)),
        ...old.keys.map((k) => request(s("assets").get(k))),
      ]);
      await done;
      for (const [i, k] of old.keys.entries()) await addAsset(blobs[i], k);
      return combine({ meta: old, pages, note });
    }
    if (expected !== undefined && (old?.updated ?? null) !== expected)
      throw new SaveConflict();
    const before = new Set(old?.keys || []),
      after = new Set(doc?.meta.keys || []);
    if (doc) {
      works.put(doc.meta, key);
      s("notes").put(doc.note, key);
      if (doc.pages) s("pages").put(doc.pages, key);
    } else for (const name of ["works", "pages", "notes"]) s(name).delete(key);
    const refs = s("refs"),
      images = s("assets");
    await Promise.all(
      [...new Set([...before, ...after])].map(async (k) => {
        if (before.has(k) === after.has(k)) return;
        const count = (await request(refs.get(k))) || 0;
        if (after.has(k)) {
          if (!count) images.put(asset(k), k);
          refs.put(count + 1, k);
        } else if (count > 1) refs.put(count - 1, k);
        else {
          refs.delete(k);
          images.delete(k);
        }
      }),
    );
    await done;
  } catch (e) {
    try {
      tx.abort();
    } catch {}
    await done.catch(() => {});
    throw e;
  }
}
function combine({ meta, pages, note }: Payload) {
  const { keys, pageCount, ...summary } = meta;
  if (!pages || pages.length !== pageCount) throw Error("作品情報が不正です");
  return { ...summary, pages, note };
}
export async function download(blob: Blob, name: string) {
  name = name.replace(/[^\p{L}\d_. -]/gu, "_").slice(-120);
  if (native) return writeBinary("share", name, blob);
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
