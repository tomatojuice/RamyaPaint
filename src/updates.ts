import { RefreshCw } from "lucide";
import { language } from "./i18n";
import { native } from "./store";
import { pending, save } from "./autosave";
import { $, modal, dialog, icon } from "./ui";

const labels = {
	ja: [
		"アプリを再読み込み",
		"新しいバージョンがあります",
		"アプリ本体を再取得して開き直します。端末の作品や設定は消えません。",
		"今すぐ更新",
		"あとで",
		"ほかのタブで作品を保存し、そちらを閉じてからお試しください。",
		"更新できませんでした。保存状態と接続を確認してください。",
	],
	en: [
		"Refresh app",
		"Update available",
		"Reload app files and restart. Your work and settings will stay on this device.",
		"Update now",
		"Later",
		"Save your work and close other RamyaPaint tabs first.",
		"Update failed. Check your saves and connection.",
	],
	"zh-CN": [
		"重新加载应用",
		"有新版本",
		"重新获取应用文件并重启，保留本机作品和设置。",
		"立即更新",
		"稍后",
		"请保存作品并关闭其他标签页。",
		"更新失败，请检查保存状态和网络。",
	],
	ko: [
		"앱 새로고침",
		"새 버전이 있습니다",
		"앱 파일을 다시 받아 시작합니다. 작품과 설정은 유지됩니다.",
		"지금 업데이트",
		"나중에",
		"저장 후 다른 탭을 닫아 주세요.",
		"저장 상태와 연결을 확인하세요.",
	],
	es: [
		"Recargar aplicación",
		"Actualización disponible",
		"Se descargarán los archivos y se reiniciará la aplicación. Se conservarán tus obras y ajustes.",
		"Actualizar ahora",
		"Más tarde",
		"Guarda tus obras y cierra las otras pestañas.",
		"Comprueba el guardado y la conexión.",
	],
	"pt-BR": [
		"Recarregar aplicativo",
		"Atualização disponível",
		"O aplicativo será baixado novamente e reiniciado. Suas obras e configurações serão mantidas.",
		"Atualizar agora",
		"Depois",
		"Salve as obras e feche as outras abas.",
		"Confira o salvamento e a conexão.",
	],
	hi: [
		"ऐप फिर से लोड करें",
		"नया संस्करण उपलब्ध है",
		"ऐप फ़ाइलें फिर से डाउनलोड होंगी और ऐप खुलेगा। आपकी कृतियाँ और सेटिंग सुरक्षित रहेंगी।",
		"अभी अपडेट करें",
		"बाद में",
		"काम सहेजकर दूसरे टैब बंद करें।",
		"सहेजने की स्थिति और कनेक्शन जाँचें।",
	],
	ru: [
		"Перезагрузить приложение",
		"Доступна новая версия",
		"Файлы приложения загрузятся заново. Работы и настройки сохранятся.",
		"Обновить",
		"Позже",
		"Сохраните работы и закройте другие вкладки.",
		"Проверьте сохранение и подключение.",
	],
};
let reg: ServiceWorkerRegistration | undefined;
let shown: ServiceWorker | null = null;
function atHome() {
	const home = $("#studioHome");
	return (
		home &&
		!home.hidden &&
		!home.inert &&
		!document.body.inert &&
		!document.hidden
	);
}
function offer() {
	const next = reg?.waiting;
	if (
		!next ||
		!reg?.active ||
		next === shown ||
		modal.open ||
		!atHome() ||
		pending
	)
		return;
	shown = next;
	confirmUpdate(true);
}
export function monitorUpdates(r: ServiceWorkerRegistration) {
	reg = r;
	const watch = () => r.installing?.addEventListener("statechange", offer);
	r.addEventListener("updatefound", watch);
	watch();
	const observer = new MutationObserver(offer);
	for (const el of [document.body, $("#studioHome"), modal])
		observer.observe(el, { attributeFilter: ["hidden", "inert", "open"] });
	let last = Date.now();
	const check = () => {
		offer();
		if (!document.hidden && navigator.onLine && Date.now() - last > 60000) {
			last = Date.now();
			void r.update().catch(() => {});
		}
	};
	document.addEventListener("visibilitychange", check);
	window.addEventListener("online", check);
	setInterval(check, 3600000);
	offer();
}
export function updateSettings() {
	if (
		native ||
		!window.isSecureContext ||
		!navigator.serviceWorker ||
		!document.querySelector("link[rel=manifest]")
	)
		return;
	const button = document.createElement("button");
	button.id = "rpRefresh";
	button.innerHTML = icon(RefreshCw) + labels[language][0];
	button.onclick = () => confirmUpdate(!!reg?.waiting);
	modal.append(button);
}
function waitForChange(worker: ServiceWorker, ready: () => boolean) {
	return new Promise<void>((resolve, reject) => {
		const timer = setTimeout(() => finish(false), 45000);
		function finish(ok: boolean) {
			clearTimeout(timer);
			worker.removeEventListener("statechange", check);
			if (ok) resolve();
			else reject(Error());
		}
		function check() {
			if (ready()) finish(true);
			else if (worker.state === "redundant") finish(false);
		}
		worker.addEventListener("statechange", check);
		check();
	});
}
function request(worker: ServiceWorker, action: string) {
	return new Promise<string>((resolve, reject) => {
		const channel = new MessageChannel();
		const timer = setTimeout(() => {
			channel.port1.close();
			reject(Error());
		}, 45000);
		channel.port1.onmessage = (e) => {
			clearTimeout(timer);
			channel.port1.close();
			resolve(e.data);
		};
		worker.postMessage(action, [channel.port2]);
	});
}
function confirmUpdate(automatic: boolean) {
	const [refresh, title, description, now, later, tabs, error] =
		labels[language];
	dialog(
		automatic ? title : refresh,
		"<p>" + description + '</p><button id="rpLater">' + later + "</button>",
		async () => {
			const cancel = $("#rpLater") as HTMLButtonElement;
			cancel.disabled = true;
			let other = false;
			try {
				if (!atHome() || !reg || !(await save())) throw Error();
				if (!reg.waiting && !reg.installing) await reg.update();
				const installing = reg.installing;
				if (installing)
					await waitForChange(installing, () =>
						["installed", "activating", "activated"].includes(installing.state),
					);
				const next = reg.waiting;
				const worker = next || reg.active;
				if (
					!worker ||
					!atHome() ||
					pending ||
					!modal.open ||
					!cancel.isConnected
				)
					throw Error();
				const result = await request(
					worker,
					next ? "rp-activate" : "rp-refresh",
				);
				other = result === "tabs";
				if (result !== "ok") throw Error();
				if (next) await waitForChange(next, () => next.state === "activated");
				if (!atHome() || pending || !modal.open || !cancel.isConnected)
					throw Error();
				location.reload();
			} catch {
				cancel.disabled = false;
				throw Error(other ? tabs : error);
			}
		},
	);
	$("#ok").textContent = automatic ? now : refresh;
	$("#rpLater").onclick = () => modal.close();
}
