import { language } from "./i18n";

const labels = {
	ja: ["利用規約", "プライバシーポリシー", "アカウント削除の申請"],
	en: ["Terms of Service", "Privacy policy", "Request account deletion"],
	"zh-CN": ["使用条款", "隐私政策", "申请删除账户"],
	ko: ["이용약관", "개인정보 처리방침", "계정 삭제 요청"],
	es: [
		"Términos de servicio",
		"Política de privacidad",
		"Solicitar la eliminación de la cuenta",
	],
	"pt-BR": [
		"Termos de uso",
		"Política de privacidade",
		"Solicitar exclusão da conta",
	],
	hi: ["सेवा की शर्तें", "गोपनीयता नीति", "खाता हटाने का अनुरोध"],
	ru: [
		"Условия использования",
		"Политика конфиденциальности",
		"Запросить удаление аккаунта",
	],
};

export function addSupport(root: Element) {
	const box = document.createElement("div");
	box.className = "paintSupport";
	const files =
		language === "ja"
			? ["TERMS.html", "PRIVACY_POLICY.html", "delete-account.html"]
			: ["TERMS_en.html", "PRIVACY_POLICY_en.html", "delete-account_en.html"];
	for (const [index, file] of files.entries()) {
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
