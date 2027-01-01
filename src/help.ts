import { enableSearch } from "./guide";
import { setupLanguage, tr } from "./i18n";
const template = (document.querySelector<HTMLTemplateElement>("#guideJa")?.content.querySelector(".guide") || document.querySelector(".guide")!).cloneNode(true);
function render() {
  if(document.querySelector("#rpBack")) document.querySelector("#rpBack")!.textContent=tr("作品を開く");
  document.title = tr("使い方") + " | RamyaPaint";
  document.querySelector("h1")!.textContent = "RamyaPaint · " + tr("使い方");
  document.querySelector(".guide")!.replaceWith(template.cloneNode(true));
  enableSearch(document);
}
setupLanguage();
window.addEventListener("paintlanguage", render);
render();
