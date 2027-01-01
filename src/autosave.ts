import { tr } from "./i18n";
import { uid, Work } from "./model";
import { thumb } from "./paint";
import { io, pack, download, native, SaveConflict } from "./store";
import { $, click, dialog, modal, toast } from "./ui";
import { art, w } from "./session";

let artworkDirty = false;
let saveId: any,
  revision = 0;
let expected: number | null = null,
  saving: Promise<boolean> | undefined;
let failure = "",
  copied = false;
export let pending = false;
export function status(text: string) {
  for (const id of ["saved", "noteSave"]) {
    const el = $("#" + id);
    el.dataset.status = text;
    el.dataset.symbol =
      text === "保存中…"
        ? "…"
        : failure
          ? "⚠"
          : text === "別名で保存済み"
            ? "⧉"
            : "✓";
    el.textContent = tr(text === "保存済み" ? "端末に保存済み" : text);
    el.setAttribute(
      "aria-label",
      tr(text) + " · " + tr("保存先とバックアップ"),
    );
    el.classList.toggle("failed", !!failure);
  }
}
function warn(e: BeforeUnloadEvent) {
  if (pending) {
    e.preventDefault();
    e.returnValue = true;
  }
}
export function save(): Promise<boolean> {
  clearTimeout(saveId);
  if (saving) return saving.then((ok) => (ok && pending ? save() : ok));
  if (!pending) return Promise.resolve(true);
  const version = revision,
    doc = w;
  const write = async () => {
    try {
      if (artworkDirty) doc.thumb = thumb(art);
      doc.updated = Math.max(Date.now(), (expected ?? 0) + 1);
      try {
        await io("put", doc.id, doc, expected, !artworkDirty);
      } catch (err) {
        if (!(err instanceof SaveConflict)) throw err;
        // Another tab edited or deleted the original. Keep both versions.
        doc.id = uid();
        doc.title += " (" + tr("コピー") + ")";
        expected = null;
        copied = true;
        $("#title b").textContent = doc.title;
        await io("put", doc.id, doc, null);
        toast("別タブで変更があったので、別作品に保存しました");
      }
      expected = doc.updated;
      if (revision === version) {
        artworkDirty = false;
        pending = false;
        failure = "";
        window.removeEventListener("beforeunload", warn);
        status(copied ? "別名で保存済み" : "保存済み");
      }
      return true;
    } catch (err) {
      failure =
        err instanceof DOMException && err.name === "QuotaExceededError"
          ? "保存容量が足りません"
          : "端末に保存できませんでした";
      status("未保存 ⚠");
      toast(tr(failure) + tr("。未保存を押して作品を書き出してください"));
      return false;
    }
  };
  saving = write().finally(() => {
    saving = undefined;
  });
  return saving;
}
export function dirty(noteOnly = false) {
  if (!noteOnly) artworkDirty = true;
  revision++;
  pending = true;
  window.addEventListener("beforeunload", warn);
  status(failure ? "未保存 ⚠" : "保存中…");
  clearTimeout(saveId);
  saveId = setTimeout(save, 480);
}
export function saveMenu() {
  if (!w) return;
  const locationText = native ? "アプリの書類領域" : "このブラウザの IndexedDB";
  dialog(
    "保存とバックアップ",
    `<div id="storageInfo"><b>${tr(failure || (pending ? "保存中…" : "保存済み"))}</b><p>${tr("保存先")} · ${tr(locationText)}</p>${tr("ノート、全ページ、写真、レイヤーを作品ごとに自動保存します。")}${native ? "" : tr("サイトデータの消去やプライベート閲覧の終了で消える場合があります。")}<p>${tr("別の端末では「作品一覧」→「作品を開く」で .rpaint を読み込んでください。")}</p></div>
  <div class="exports"><button id="retry">${tr("今すぐ保存")}</button><button id="backup">${tr("作品をファイルに保存")}<small>${tr("ノートと絵をまとめて再編集　.rpaint")}</small></button><button id="plain">${tr("ノート本文を保存")}<small>${tr("文字のみ　.txt")}</small></button></div>`,
  );
  click("retry", async () => {
    modal.close();
    if (await save()) toast("保存済みです");
    else saveMenu();
  });
  click("backup", async () => {
    modal.close();
    return download(await pack(w), w.title + ".rpaint");
  });
  click("plain", () => {
    modal.close();
    return download(
      new Blob([w.plain], { type: "text/plain;charset=utf-8" }),
      w.title + ".txt",
    );
  });
}
click("saved", saveMenu);
click("noteSave", saveMenu);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && pending) void save();
});
window.addEventListener("pagehide", () => {
  if (pending) void save();
});

export function resetSave(data: Work, existing: boolean) {
  artworkDirty = false;
  expected = existing ? data.updated : null;
  copied = false;
  failure = "";
}
