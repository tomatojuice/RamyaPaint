import { language } from "./i18n";

const labels = {
	ja: ["プライバシーポリシー", "アカウント削除の申請"],
	en: ["Privacy policy", "Request account deletion"],
	"zh-CN": ["隐私政策", "申请删除账户"],
	ko: ["개인정보 처리방침", "계정 삭제 요청"],
	es: ["Política de privacidad", "Solicitar la eliminación de la cuenta"],
	"pt-BR": ["Política de privacidade", "Solicitar exclusão da conta"],
	hi: ["गोपनीयता नीति", "खाता हटाने का अनुरोध"],
	ru: ["Политика конфиденциальности", "Запросить удаление аккаунта"],
};

export function addSupport(root: Element) {
	const box = document.createElement("div");
	box.className = "paintSupport";
	for (const [index, file] of [
		"PRIVACY_POLICY.html",
		"delete-account.html",
	].entries()) {
		const link = document.createElement("a");
		link.href = "https://tomatojuice.github.io/RamyaPaint/" + file;
		link.target = "_blank";
		link.rel = "noopener noreferrer";
		link.textContent = labels[language][index] + " ↗";
		link.onclick = (event) => {
			const host = (
				window as Window & {
					ReactNativeWebView?: { postMessage(message: string): void };
				}
			).ReactNativeWebView;
			if (!host) return;
			event.preventDefault();
			host.postMessage(JSON.stringify({ action: "support", key: file }));
		};
		box.append(link);
	}
	root.append(box);
}
