import i18next from "i18next";
import ja from "./locales/ja.json";
import en from "./locales/en.json";
import zh from "./locales/zh-CN.json";
import ko from "./locales/ko.json";
import es from "./locales/es.json";
import pt from "./locales/pt-BR.json";
import hi from "./locales/hi.json";
import ru from "./locales/ru.json";

const tables = { en, ja, "zh-CN": zh, ko, es, "pt-BR": pt, hi, ru };
export type Locale = keyof typeof tables;
const names: Record<Locale, string> = {
  en: "English",
  ja: "日本語",
  "zh-CN": "简体中文",
  ko: "한국어",
  es: "Español",
  "pt-BR": "Português (Brasil)",
  hi: "हिन्दी",
  ru: "Русский",
};
const preference = "RamyaPaint.language";
const supported = (s: string): s is Locale => Object.hasOwn(tables, s);
const host = window as Window & {
  paintLocale?: { choice: string; language: string };
  ReactNativeWebView?: { postMessage: (msg: string) => void };
};
function detect(): Locale {
  const code = (host.paintLocale?.language || navigator.language || "en")
    .replaceAll("_", "-")
    .toLowerCase();
  const base = code.split("-")[0];
  if (base === "zh") return /-(hant|tw|hk|mo)(-|$)/.test(code) ? "en" : "zh-CN";
  if (base === "pt") return "pt-BR";
  return supported(base) ? base : "en";
}
let choice = "auto";
try {
  const saved = host.paintLocale?.choice ?? localStorage.getItem(preference);
  if (saved && supported(saved)) choice = saved;
} catch {}
const route = document.documentElement.dataset.route;
if (route && supported(route)) choice=route;
export let language = supported(choice) ? choice : detect();
const engine = i18next.createInstance();
void engine.init({
  resources: Object.fromEntries(
    Object.entries(tables).map(([k, translation]) => [k, { translation }]),
  ),
  lng: language,
  initAsync: false,
  fallbackLng: "en",
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
});
document.documentElement.lang = language;
export function tr(key: string): string {
  return Object.hasOwn(ja, key) ? engine.t(key) : key;
}
const bindings: Array<() => void> = [];
function update() {
  language = supported(choice) ? choice : detect();
  void engine.changeLanguage(language);
  document.documentElement.lang = language;
  bindings.forEach((f) => f());
  window.dispatchEvent(new Event("paintlanguage"));
}
export function setupLanguage() {
  // Only bind the initial interface, never project or editor content.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const node = n,
      raw = node.textContent || "",
      key = raw.trim();
    if (
      !node.parentElement?.closest("#pick, #rows, #editor, #title") &&
      Object.hasOwn(ja, key)
    )
      bindings.push(() => {
        node.textContent = raw.replace(key, tr(key));
      });
  }
  for (const el of document.querySelectorAll("[title],[aria-label]")) {
    for (const attr of ["title", "aria-label"]) {
      const key = el.getAttribute(attr);
      if (key && Object.hasOwn(ja, key))
        bindings.push(() => el.setAttribute(attr, tr(key)));
    }
  }
  bindings.forEach((f) => f());
  function choose(code:string){
        choice = code;
        try {
          if (host.ReactNativeWebView)
            host.ReactNativeWebView.postMessage(
              JSON.stringify({ action: "language", key: choice }),
            );
          else localStorage.setItem(preference, choice);
        } catch {}
        update();
  }
  if(route!==undefined)document.addEventListener("click",e=>{
    if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const a=e.target instanceof Element?e.target.closest<HTMLAnchorElement>(".rpLanguages a"):null;
    if(!a||!supported(a.lang))return;
    e.preventDefault();
    choose(a.lang);
  });
  const button = document.getElementById("language")!;
  button.onclick = () => {
    const menu = document.createElement("dialog");
    menu.id = "languageMenu";
    menu.setAttribute("aria-labelledby", "langTitle");
    const h = document.createElement("h2");
    h.id = "langTitle";
    h.textContent = tr("言語");
    const close = document.createElement("button");
    close.textContent = "×";
    close.setAttribute("aria-label", tr("閉じる"));
    close.onclick = () => menu.close();
    h.append(close);
    menu.append(h);
    for (const [code, label] of Object.entries({
      auto: tr("システム設定に従う") + " (" + names[detect()] + ")",
      ...names,
    })) {
      const b = document.createElement("button");
      b.dataset.lang = code;
      b.textContent = label;
      if (code !== "auto") b.lang = code;
      b.setAttribute("aria-pressed", String(code === choice));
      b.onclick = () => {
        menu.close();
        choose(code);
      };
      menu.append(b);
    }
    document.body.append(menu);
    menu.onclose = () => menu.remove();
    menu.showModal();
  };
  window.addEventListener("storage", (e) => {
    if (route || host.paintLocale || e.key !== preference) return;
    choice = e.newValue && supported(e.newValue) ? e.newValue : "auto";
    const active = document.querySelector("dialog[open]");
    if (active) active.addEventListener("close", update, { once: true });
    else update();
  });
  window.addEventListener("languagechange", () => {
    if (choice !== "auto" || language === detect()) return;
    const active = document.querySelector("dialog[open]");
    if (active)
      active.addEventListener("close", () => update(), { once: true });
    else update();
  });
}
