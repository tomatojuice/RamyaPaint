import { monitorUpdates } from "./updates";
import { tr } from "./i18n";
import { native } from "./store";
let state = "起動用のデータを確認中…";
function show(message?: string) {
  if (message) state = message;
  const target = document.querySelector("#offlineState");
  if (target)
    target.textContent =
      (navigator.onLine ? "" : tr("通信なし") + " ・ ") + tr(state);
  document
    .querySelector("#help")
    ?.classList.toggle("offline", !navigator.onLine);
}
export function displayState() {
  show();
}
export async function startOffline() {
  window.addEventListener("offline", displayState);
  window.addEventListener("online", displayState);
  if (
    native ||
    location.protocol === "file:" ||
    !document.querySelector("link[rel=manifest]")
  ) {
    show("アプリ本体とヘルプは端末内にあります");
    return;
  }
  if (!window.isSecureContext || !("serviceWorker" in navigator)) {
    show("オフライン起動には HTTPS と対応ブラウザが必要です");
    return;
  }
  const fail = () =>
    show("オフライン起動を確認できません。接続と空き容量を確認してください");
  try {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    monitorUpdates(registration);
    function check() {
      const worker = registration.active;
      if (!worker) return;
      const channel = new MessageChannel();
      const timer = setTimeout(fail, 8000);
      channel.port1.onmessage = (e) => {
        clearTimeout(timer);
        channel.port1.close();
        if (!e.data) return fail();
        show(
          registration.waiting
            ? "更新があります。保存後に全タブを閉じて開き直してください"
            : "オフライン起動の準備完了",
        );
      };
      worker.postMessage("check", [channel.port2]);
    }
    const watch = () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "redundant" && !registration.active) fail();
        if (
          worker.state === "activated" ||
          (worker.state === "installed" && registration.active)
        )
          check();
      });
    };
    registration.addEventListener("updatefound", watch);
    watch();
    if (registration.active) check();
    else if (!registration.installing && !registration.waiting) fail();
    navigator.serviceWorker.addEventListener("controllerchange", check);
  } catch {
    fail();
  }
}
