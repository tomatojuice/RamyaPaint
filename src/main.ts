import { tr } from "./i18n";
import { demo, uid, page, Work } from "./model";
import { activate, prepare } from "./paint";
import { io, native } from "./store";
import { $, click, dialog, modal, toast } from "./ui";
import { w, pi, cursor, p, selectWork, selectPage } from "./session";
import { save, dirty, saveMenu, pending, resetSave, status } from "./autosave";
import { fit } from "./viewport";
import { tool, updateTool } from "./tools";
import { refresh, initCanvas, resizeCanvas, resetHistory } from "./canvas";
import { enableSearch } from "./guide";
import { startOffline, displayState } from "./offline";
import { current } from "./pointer";
import { setupHome, showHome } from "./home";
import { initGallery } from "./gallery";
import "./export";
import { connectNotebook, artworkChanged, toggleNote } from "./notebook";

function help() {
  dialog(
    "使い方",
    '<div id="offlineState" role="status"></div>' +
      $("#guideContent").innerHTML,
  );
  modal.scrollTop = 0;
  displayState();
  enableSearch(modal);
}
click("help", help);
startOffline();
async function load(data: Work, existing = false) {
  if (pending && !(await save())) return;
  const seen = new Set<string>();
  let migrated = false;
  for (const pg of data.pages) {
    if (typeof pg.id !== "string" || !pg.id || seen.has(pg.id)) {
      pg.id = uid();
      migrated = true;
    }
    seen.add(pg.id);
  }
  function migrate(n: any) {
    if (
      n?.type === "drawing" &&
      !n.attrs?.pageId &&
      Number.isInteger(n.attrs?.page)
    ) {
      n.attrs = { pageId: data.pages[n.attrs.page]?.id ?? null };
      migrated = true;
    }
    if (Array.isArray(n?.content)) n.content.forEach(migrate);
  }
  migrate(data.note);
  await prepare(data);
  resetHistory();
  resetSave(data, existing);
  selectWork(data);
  resizeCanvas();
  $("#title b").textContent = w.title;
  connectNotebook(go);
  toggleNote(false);
  show(0);
  tool("brush");
  if (existing && !migrated) status("保存済み");
  else dirty();
}
async function go(i: number) {
  if (!w.pages[i] || document.body.inert || current) return;
  document.body.inert = true;
  try {
    await activate(w.pages[i]);
    show(i);
  } catch {
    toast("不明な画像です");
  } finally {
    document.body.inert = false;
  }
}
function show(i: number) {
  selectPage(i);
  cursor.layer = p().layers.length - 1;
  refresh();
  fit();
}
click("prev", () => go(pi - 1));
click("next", () => go(pi + 1));
click("addPage", () => {
  if (w.pages.length >= 100) return toast("上限は100ページです");
  w.pages.push(page(p().paper));
  go(w.pages.length - 1);
  dirty();
});
window.onkeydown = (e) => {
  if (
    document.body.inert ||
    !$("#studioHome").hidden ||
    document.querySelector("dialog[open]") ||
    current ||
    !w
  )
    return;
  if (e.key === "F1") {
    e.preventDefault();
    help();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    save().then((ok) => (ok ? toast("保存済みです") : saveMenu()));
    return;
  }
  if (e.target !== document.body) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === "z") {
      e.preventDefault();
      $(e.shiftKey ? "#redo" : "#undo").click();
    }

    return;
  }
  const k = (
    {
      b: "brush",
      e: "erase",
      v: "move",
      h: "hand",
      i: "picker",
      t: "text",
    } as any
  )[e.key];
  if (k) tool(k);
};
async function init() {
  let list: Work[] = [];
  try {
    list = await io("all");
  } catch {
    toast("端末の保存領域を確認してください");
  }
  if (list.length)
    try {
      await load(
        await io("get", list.sort((a, b) => b.updated - a.updated)[0].id),
        true,
      );
      return;
    } catch {
      toast("作品情報が不正です");
    }
  await load(demo());
}
import { setupLanguage } from "./i18n";
setupLanguage();
window.addEventListener("paintlanguage", () => {
  updateTool();
  if (w) refresh();
  const state = $("#saved").dataset.status;
  if (state) status(state);
  for (const el of document.querySelectorAll<HTMLElement>(
    "#editor [data-placeholder]",
  ))
    el.dataset.placeholder = tr("アイデアや、描いているときに気づいたことを…");
  for (const el of document.querySelectorAll("figure img[data-page]"))
    el.nextElementSibling!.textContent =
      tr("ページを編集") +
      " " +
      (Number(el.getAttribute("data-page")) + 1) +
      " ↗";
});
initCanvas(artworkChanged);
initGallery(load);
setupHome();
document.body.inert = true;
init().then(() => showHome()).finally(() => {
  document.body.inert = false;
  document.body.classList.remove("rpStarting");
  if (native) requestAnimationFrame(() => native.postMessage(JSON.stringify({ action: "editorReady" })));
});
