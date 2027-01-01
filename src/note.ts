import { w } from "./session";
import { tr } from "./i18n";
import { Editor, Node } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
export function note(
  el: HTMLElement,
  content: any,
  changed: (doc: any, text: string) => void,
  open: (i: number) => void,
) {
  const drawing = Node.create({
    name: "drawing",
    group: "block",
    atom: true,
    addAttributes: () => ({ pageId: { default: null } }),
    renderHTML: ({ node }) => [
      "div",
      { "data-page-id": node.attrs.pageId },
      tr("スケッチ"),
    ],
    addNodeView:
      () =>
      ({ node }) => {
        const dom = document.createElement("figure"),
          img = new Image(),
          caption = document.createElement("figcaption");
        const index = () =>
          w.pages.findIndex((pg) => pg.id === node.attrs.pageId);
        const i = index();
        img.dataset.pageId = node.attrs.pageId;
        img.dataset.page = String(i);
        caption.textContent = tr("ページを編集") + " " + (i + 1) + " ↗";
        dom.append(img, caption);
        dom.onclick = () => open(index());
        return { dom };
      },
  });
  return new Editor({
    element: el,
    extensions: [
      StarterKit.configure({ link: false, heading: { levels: [2] } }),
      drawing,
      Placeholder.configure({
        placeholder: () => tr("アイデアや、描いているときに気づいたことを…"),
      }),
    ],
    content: content || undefined,
    onUpdate: ({ editor }) => changed(editor.getJSON(), editor.getText()),
  });
}
