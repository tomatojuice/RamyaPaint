import { addSupport } from "./support";
import { rasterPDF } from "./pdf";
import { tr, language } from "./i18n";
import { Trash2 } from "lucide";
import { render, renderPage } from "./paint";
import { pack, download } from "./store";
import { $, field, btn, esc, click, dialog, confirmDelete, modal } from "./ui";
import { art, w, p } from "./session";
import { restoreWork } from "./gallery";

click("export", () => {
	dialog(
		"書き出す",
		`<div class="exports"><button id="project">${tr("RamyaPaint 作品")}<small>${tr("全ページ・レイヤー・ノートを保存　.rpaint")}</small></button><button id="png">PNG<small>${tr("現在のページ・透明対応")}</small></button><button id="jpg">JPEG<small>${tr("現在のページ・白背景")}</small></button><button id="pdf">PDF<small>${tr("すべての絵のページ")}</small></button><button id="txt">${tr("テキスト")}<small>${tr("ノート本文　.txt")}</small></button></div>`,
	);
	const send = (blob: Blob, ext: string) => {
		modal.close();
		return download(blob, w.title + "." + ext);
	};
	click("project", async () => send(await pack(w), "rpaint"));
	click("txt", () => send(new Blob([w.plain], { type: "text/plain" }), "txt"));
	click("png", () => art.toBlob((b) => b && send(b, "png")));
	function white(t: HTMLCanvasElement) {
		const g = t.getContext("2d")!;
		g.globalCompositeOperation = "destination-over";
		g.fillStyle = "#fff";
		g.fillRect(0, 0, w.w, w.h);
		return t;
	}
	click("jpg", () =>
		white(render(w, p())).toBlob(
			(b) => b && send(b, "jpg"),
			"image/jpeg",
			0.94,
		),
	);
	click("pdf", async () => {
		const button = field("pdf");
		button.disabled = true;
		const doc = w;
		try {
			const blob = await rasterPDF(doc.w, doc.h, doc.pages.length, async (i) =>
				white(await renderPage(doc, doc.pages[i])),
			);
			if (doc === w && button.isConnected && modal.open) send(blob, "pdf");
		} catch {
			button.textContent = "PDF ⚠";
		} finally {
			button.disabled = false;
		}
	});
});
declare const CLOUD: boolean;
if (
	CLOUD &&
	(!(window as any).ReactNativeWebView || (window as any).paintAccount)
) {
	$("#cloud").hidden = false;
	click("cloud", cloudMenu);
}
async function cloudMenu() {
	if (!navigator.onLine) {
		dialog(
			"Ramya Cloud",
			`<p>${tr("接続後にもう一度お試しください。作品は端末に保存できます。")}</p>`,
		);
		return;
	}
	const { openAccount } = await import("./account");
	await openAccount(listCloud);
}
async function listCloud(email: string, logout: () => Promise<void>) {
	const { backup, upload, fetchWork } = await import("./cloud");
	const {
		rows,
		used,
	}: { rows: { id: string; title: string; created: string }[]; used: number } =
		await (await backup()).json();
	dialog(
		"Ramya Cloud",
		`<div class="identityLine"><b>${esc(email)}</b><button id="logout">${tr("ログアウト")}</button></div>
    <progress max="2147483648" value="${used}"></progress><small>${(used / 1048576).toFixed(1)} / 2048 MiB ${tr("使用中")}</small>
 <button id="upload" class="primary">${tr("現在の作品を追加保存")}</button><p>${tr("保存履歴を選ぶと別の作品として復元します。")}</p>
 ${rows.map((r, j) => `<div class="bar"><button id="restore${j}">${esc(r.title.slice(0, 11))} <small>${new Date(r.created).toLocaleDateString(language)}</small></button>${btn("erase" + j, Trash2, "削除")}</div>`).join("")}`,
	);
	addSupport(modal);
	click("logout", async () => {
		await logout();
		modal.close();
	});
	click("upload", async () => {
		const buttons = Array.from(modal.querySelectorAll("button"));
		buttons.forEach((b) => (b.disabled = true));
		modal.oncancel = (e) => e.preventDefault();
		try {
			const button = field("upload");
			const label = button.textContent;
			try {
				await upload(
					w,
					(n, total) =>
						(button.textContent = label + " · " + n + " / " + total),
				);
			} finally {
				button.textContent = label;
			}
			if (!modal.open || !button.isConnected) return;
			await listCloud(email, logout);
		} finally {
			if (buttons[0].isConnected) {
				buttons.forEach((b) => (b.disabled = false));
				modal.oncancel = null;
			}
		}
	});
	rows.forEach((r, j) => {
		click("restore" + j, async () => restoreWork(await fetchWork(r.id)));
		click("erase" + j, () =>
			confirmDelete(
				"このバックアップを削除しますか？",
				esc(r.title),
				() => backup("/" + r.id, "DELETE"),
				() => listCloud(email, logout),
			),
		);
	});
}
