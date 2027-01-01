import { addSupport } from "./support";
import { language, tr } from "./i18n";
import guides from "./i18n/help.json";

function translateGuide(root: ParentNode) {
  if (language === "ja") return;
  const [intro, ...sections] = guides[language];
  const guide = root.querySelector<HTMLElement>(".guide")!;
  guide.querySelector(".guideIntro")!.textContent = intro;
  const search = guide.querySelector<HTMLInputElement>("#findHelp")!;
  search.placeholder = tr("使い方を検索");
  search.setAttribute("aria-label", search.placeholder);
  guide.querySelector("#noHelp")!.textContent = tr("該当なし");
  const headings = [
    "新規作成",
    "ブラシ",
    "仕上がりプレビュー",
    "レイヤー設定",
    "写真",
    "文字",
    "ノート",
    "保存とバックアップ",
    "通信なし",
    "保存先とバックアップ",
    "キーボードショートカット",
    "言語",
  ];
  guide.querySelectorAll("details").forEach((item, i) => {
    const title = document.createElement("summary"),
      body = document.createElement("p");
    title.textContent = tr(headings[i]);
    body.textContent = sections[i];
    if (i === 5) title.textContent += " · " + tr("図形") + " · " + tr("拡大");
    if (i === 10)
      body.textContent +=
        " " +
        ["ブラシ", "消しゴム", "移動", "手のひら", "スポイト", "文字"]
          .map((k, j) => "BEVHIT"[j] + " " + tr(k))
          .join(" · ");
    item.replaceChildren(title, body);
  });
}
export function enableSearch(root: ParentNode) {
  translateGuide(root);
  addSupport(root.querySelector(".guide")!);
  const input = root.querySelector<HTMLInputElement>("#findHelp")!;
  const entries = [...root.querySelectorAll("details")];
  input.oninput = () => {
    const q = input.value.normalize("NFKC").trim().toLowerCase();
    for (const item of entries) {
      item.hidden = !item.textContent
        ?.normalize("NFKC")
        .toLowerCase()
        .includes(q);
      item.open = !!q && !item.hidden;
    }
    root.querySelector<HTMLElement>("#noHelp")!.hidden = entries.some(
      (item) => !item.hidden,
    );
  };
}
