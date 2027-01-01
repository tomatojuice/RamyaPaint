import { thumb, renderPage } from "./paint";
import { $, click, panel } from "./ui";
import { art, w, pi } from "./session";
import { save, dirty, pending } from "./autosave";
import { note } from "./note";

let editor: ReturnType<typeof note>;
export function connectNotebook(go: (index: number) => void) {
  editor?.destroy();
  $("#notes").removeAttribute("disabled");
  editor = note(
    $("#editor"),
    w.note,
    (doc, text) => {
      w.note = doc;
      w.plain = text;
      dirty(true);
      requestAnimationFrame(previews);
    },
    (i) => {
      if (w.pages[i]) {
        toggleNote(false);
        go(i);
      }
    },
  );
}
const rendered = new WeakMap<HTMLImageElement, number>();
let running = false,
  requested = false;
let version = 0;
export function artworkChanged() {
  version++;
  for (const im of document.querySelectorAll<HTMLImageElement>("figure img"))
    if (im.dataset.pageId === w.pages[pi].id) rendered.set(im, -1);
  void previews();
}
export async function previews() {
  requested = true;
  if (running) return;
  running = true;
  try {
    while (requested) {
      requested = false;
      if ($("article").hidden) return;
      for (const im of document.querySelectorAll<HTMLImageElement>(
        "figure img",
      )) {
        if (requested || $("article").hidden) break;
        const i = w.pages.findIndex((pg) => pg.id === im.dataset.pageId);
        if (i === pi) {
          if (rendered.get(im) !== version) {
            im.src = thumb(art);
            rendered.set(im, version);
          }
        } else if ((!im.src || rendered.get(im) === -1) && w.pages[i]) {
          try {
            const t = await renderPage(w, w.pages[i]);
            if (im.isConnected && !requested) {
              im.src = thumb(t);
              rendered.set(im, version);
            }
            t.width = 0;
          } catch {
            im.alt = "⚠";
          }
        }
      }
    }
  } finally {
    running = false;
  }
}
export function toggleNote(on: boolean) {
  if (!on && pending) void save();
  $("article").hidden = !on;
  panel();
  $("#notes").classList.toggle("active", on);
  previews();
}
click("notes", () => toggleNote(!!$("article").hidden));
click("closeNote", () => toggleNote(false));
click("insert", () => {
  editor
    .chain()
    .focus()
    .insertContent([
      { type: "drawing", attrs: { pageId: w.pages[pi].id } },
      { type: "paragraph" },
    ])
    .run();
  previews();
});
[
  "toggleBold",
  "toggleItalic",
  "toggleStrike",
  "toggleHeading",
  "toggleBulletList",
  "toggleOrderedList",
  "toggleBlockquote",
  "undo",
  "redo",
].forEach((key, i) =>
  click("fmt" + i, () => {
    (editor.chain().focus() as any)[key]({ level: 2 }).run();
    previews();
  }),
);
