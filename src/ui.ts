import { tr } from "./i18n";
import { X, createElement } from "lucide";

export const $ = (s: string) => document.querySelector(s) as HTMLElement;
export const field = (id: string) => $("#" + id) as HTMLInputElement;
export const icon = (i: any) => createElement(i).outerHTML;
export const btn = (id: string, i: any, name: string, show = false) =>
  `<button id="${id}" title="${tr(name)}" aria-label="${tr(name)}">${icon(i)}${show ? "<span>" + tr(name) + "</span>" : ""}</button>`;
export const esc = (x: string) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
export const click = (id: string, f: () => any) => ($("#" + id).onclick = f);
export const options = (arr: string[], sel = "") =>
  arr
    .map(
      (a) =>
        `<option value="${a}" ${a === sel ? "selected" : ""}>${tr(a)}</option>`,
    )
    .join("");
export const slider = (
  id: string,
  name: string,
  max: number,
  v: number,
  min = 0,
) =>
  `<label>${tr(name)}<output id="${id}Out">${v}</output></label><input type=range id="${id}" min="${min}" max="${max}" value="${v}">`;
let toastId: any;
export function toast(s: string) {
  $("#msg").textContent = tr(s);
  clearTimeout(toastId);
  toastId = setTimeout(() => ($("#msg").textContent = ""), 2700);
}
window.addEventListener("unhandledrejection", (e) =>
  toast(e.reason?.message || "処理に失敗しました"),
);
export const modal = $("dialog") as HTMLDialogElement;
export function dialog(name: string, html: string, ok?: () => unknown) {
  modal.innerHTML = `<h2>${tr(name)}<i></i>${btn("close", X, "閉じる")}</h2>${html}${ok ? '<button class="primary" id="ok">' + tr("決定") + "</button>" : ""}`;
  const close = field("close");
  close.onclick = () => modal.close();
  modal.oncancel = null;
  if (ok) {
    const button = field("ok");
    const error = document.createElement("p");
    error.setAttribute("role", "alert");
    error.hidden = true;
    modal.append(error);
    button.onclick = async () => {
      if (button.disabled || !button.isConnected) return;
      error.hidden = true;
      const label = button.textContent;
      try {
        const result = ok();
        let value = result;
        if (result instanceof Promise && button.isConnected) {
          button.disabled = close.disabled = true;
          button.textContent = "…";
          button.setAttribute("aria-busy", "true");
          modal.oncancel = (event) => event.preventDefault();
        }
        if (result instanceof Promise) value = await result;
        // A callback may have reused this dialog to display a new screen.
        if (value !== false && button.isConnected && modal.open) modal.close();
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (!button.isConnected) return toast(message || "処理に失敗しました");
        error.textContent = tr(message || "処理に失敗しました");
        error.hidden = false;
      } finally {
        if (button.isConnected && button.disabled) {
          modal.oncancel = null;
          button.disabled = close.disabled = false;
          button.textContent = label;
          button.removeAttribute("aria-busy");
        }
      }
    };
  }
  modal.showModal();
}
export function panel(name = "") {
  $("aside").className = name;
}
click("settings", () => panel("props"));
click("layers", () => panel("stack"));
click("hide", () => panel());
click("hide2", () => panel());

export function confirmDelete(
  title: string,
  html: string,
  erase: () => Promise<unknown>,
  refresh: () => Promise<void>,
) {
  dialog(title, html, async () => {
    await erase();
    try {
      await refresh();
    } catch {
      // Deletion succeeded. Retrying must only reload the list.
      dialog(
        "削除",
        "<p>" + tr("削除しました。一覧を再読み込みしてください。") + "</p>",
        refresh,
      );
    }
  });
}
