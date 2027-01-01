import { tr } from "./i18n";
import { PenTool, FilePlus, FolderOpen, Trash2 } from "lucide";
import { demo, work, uid, Work } from "./model";
import { toggleNote } from "./notebook";
import { type Entry, io, readBinary, unpack, bridge, native } from "./store";
import {
  $,
  field,
  btn,
  esc,
  click,
  options,
  dialog,
  confirmDelete,
  modal,
  toast,
} from "./ui";
import { w, p } from "./session";
import { save, saveMenu } from "./autosave";
import { change } from "./canvas";

const papers = ["白紙", "方眼", "罫線", "ドット", "透明"];
type OpenWork = (data: Work, existing?: boolean) => Promise<void>;
let load: OpenWork;
export function initGallery(open: OpenWork) {
  load = open;
}
click("title", () => {
  dialog(
    "作品の情報",
    `<label>${tr("タイトル")}</label><input id="name" value="${esc(w.title)}"><label>${tr("ノートブック")}</label><input id="book" value="${esc(w.book)}"><label>${tr("タグ")}</label><input id="tags" value="${esc(w.tags)}" placeholder="${tr("スペース区切り")}"><label>${tr("このページの用紙")}</label><select id="paper">${options(papers, p().paper)}</select><label><input id="star" type="checkbox" ${w.star ? "checked" : ""}> ${tr("お気に入り")}</label>`,
    () => {
      w.title = field("name").value.trim() || tr("無題");
      w.book = field("book").value;
      w.tags = field("tags").value;
      w.star = field("star").checked;
      $("#title b").textContent = w.title;
      change(() => (p().paper = field("paper").value));
    },
  );
});
async function gallery() {
  if (!(await save())) return saveMenu();
  const list: Entry[] = (await io("all")).sort(
    (x: Entry, y: Entry) => y.updated - x.updated,
  );
  dialog(
    "作品一覧",
    `<div class="bar">${btn("new", FilePlus, "新規作成", true)}${btn("open", FolderOpen, "作品を開く", true)}${btn("sample", PenTool, "見本", true)}</div><input type=search placeholder="${tr("タイトル・本文・タグ・ノートブックを検索")}" id="search"><div class="grid" id="shelf"></div>`,
  );
  function filter() {
    const shelf = $("#shelf");
    shelf.innerHTML = "";
    list
      .filter((v) =>
        [v.title, v.tags, v.book, v.plain]
          .join(" ")
          .toLowerCase()
          .includes(field("search").value.toLowerCase()),
      )
      .sort((a, b) => Number(b.star) - Number(a.star))
      .forEach((v, j) => {
        const el = document.createElement("div");
        el.innerHTML = `<button id="go${j}"><img><b>${v.star ? "★ " : ""}${esc(v.title)}</b><small>${esc(v.book)} · ${v.pageCount} ${tr("ページ")}</small></button>${btn("del" + j, Trash2, "削除")}`;
        el.querySelector("img")!.src = v.thumb;
        shelf.append(el);
        click("go" + j, async () => {
          modal.close();
          if (v.id !== w.id) await load(await io("get", v.id), true);
        });
        click("del" + j, () =>
          confirmDelete(
            "作品を削除",
            `<p>“${esc(v.title)}” ${tr("を端末から削除します。元に戻せません。")}</p>`,
            async () => {
              try {
                await io("delete", v.id, undefined, v.updated);
              } catch {
                throw Error(
                  "削除できませんでした。作品一覧を開き直してください",
                );
              }
            },
            async () => {
              if (v.id === w.id)
                await load(
                  list.length > 1
                    ? await io("get", list.find((d) => d.id !== v.id)!.id)
                    : work(),
                  list.length > 1,
                );
              await gallery();
            },
          ),
        );
      });
  }
  field("search").oninput = filter;
  filter();
  click("new", () =>
    dialog(
      "新規作成",
      `<input id="name" placeholder="${tr("作品タイトル")}"><div class="bar"><label>${tr("幅 px")}<input type=number value=1600 id="width"></label><label>${tr("高さ px")}<input type=number value=1200 id="height"></label></div><label>${tr("用紙")}</label><select id="paper">${options(papers)}</select><label><input id="asNote" type=checkbox> ${tr("ノートを開いて始める")}</label><small id="error"></small>`,
      () => {
        const x = +field("width").value,
          y = +field("height").value;
        if (
          ![x, y].every((n) => Number.isInteger(n) && n >= 64 && n <= 4096) ||
          x * y > 9000000
        ) {
          $("#error").textContent = tr("各辺64〜4096px、合計900万画素まで");
          return false;
        }
        const n = field("asNote").checked;
        load(
          work(field("name").value || tr("無題"), x, y, field("paper").value),
        ).then(() => toggleNote(n));
      },
    ),
  );
  click("sample", () => {
    modal.close();
    load(demo());
  });
  click("open", async () => {
    if (native) {
      const button = field("open");
      button.disabled = true;
      try {
        const data = await bridge("open");
        if (data) await restore(await readBinary("selected", Number(data)));
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        const label = ["作品ファイルを選んでください","非対応の作品形式・容量です"].includes(message)
          ? message : "ファイルエラー";
        if (button.isConnected && modal.open) {
          const notice = modal.querySelector('[role="alert"]') || modal.appendChild(document.createElement("p"));
          notice.setAttribute("role","alert");
          notice.textContent = tr(label);
          button.closest(".bar")?.after(notice);
        } else toast(label);
      } finally {
        button.disabled = false;
      }
    } else field("file").click();
  });
}
click("home", gallery);
export async function restore(data: Uint8Array) {
  return restoreWork(await unpack(data));
}
export async function restoreWork(d: Work) {
  if (!(await save())) return saveMenu();
  d.id = uid();
  d.thumb = "";
  modal.close();
  await load(d);
  toast("別の作品として読み込みました");
}
field("file").onchange = async () => {
  const f = field("file").files?.[0];
  field("file").value = "";
  if (f && f.size > 258 * 1024 ** 2) throw Error("非対応の作品形式・容量です");
  if (f) await restore(new Uint8Array(await f.arrayBuffer()));
};

// Native only. Dismiss the banner on close, search, or replacement by another dialog.
const galleryHost = native;
if (galleryHost) {
  let previous = 0;
  function reportGallery() {
    const shelf = modal.open ? modal.querySelector("#shelf") : null;
    const searching = modal.querySelector("#search") === document.activeElement;
    const state = !shelf ? 0 : shelf.childElementCount && !searching ? 2 : 1;
    if (previous === state) return;
    previous = state;
    galleryHost?.postMessage(JSON.stringify({action:"galleryVisibility",state}));
  }
  new MutationObserver(reportGallery).observe(modal,{
    subtree:true, childList:true, attributes:true, attributeFilter:["open"]
  });
  modal.addEventListener("focusin",reportGallery);
  modal.addEventListener("focusout",()=>queueMicrotask(reportGallery));
}
