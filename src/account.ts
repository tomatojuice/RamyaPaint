import { addSupport } from "./support";
import { account } from "./identity";
import { tr, language } from "./i18n";
import { dialog, modal, field, click, esc } from "./ui";
type View = "login" | "register" | "reset" | "verify" | "retry";
function reason(e: unknown) {
	const code = (e as { code?: string })?.code || String((e as Error)?.message);
	switch (code) {
		case "auth/invalid-credential":
		case "auth/user-not-found":
		case "auth/wrong-password":
		case "auth/invalid-email":
			return "メールアドレスとパスワードを確認してください";
		case "auth/email-already-in-use":
			return "登録できません。ログインかパスワード再設定をお試しください";
		case "auth/weak-password":
		case "auth/password-does-not-meet-requirements":
			return "より強いパスワードを設定してください";
		case "auth/too-many-requests":
			return "しばらく待ってから再試行してください";
		case "auth/popup-closed-by-user":
		case "cancelled":
			return "";
		case "auth/network-request-failed":
			return "通信できませんでした";
		case "このアカウントではクラウドを利用できません":
			return code;
		default:
			return "処理に失敗しました";
	}
}
export async function openAccount(
	show: (email: string, logout: () => Promise<void>) => Promise<void>,
) {
	let email = "",
		google = false;
	const run = (action: string, pw = "") => account(action, language, email, pw);
	const logout = async () => {
		await run("logout");
	};
	function display(view: View, message = "") {
		const register = view === "register",
			reset = view === "reset",
			verify = view === "verify",
			retry = view === "retry";
		const button = (id: string, key: string, style = "") =>
			'<button type="button" class="' +
			style +
			'" id="' +
			id +
			'">' +
			tr(key) +
			"</button>";
		const controls =
			verify || retry
				? "<b>" +
					esc(email) +
					"</b>" +
					(verify
						? "<p>" +
							tr("届いたメールのリンクを開いてください") +
							"</p>" +
							button("checkEmail", "確認しました", "primary") +
							button("resend", "確認メールを再送")
						: button("refreshCloud", "再試行", "primary")) +
					button("exitAccount", "ログアウト")
				: '<form id="accountForm">' +
					(google && !reset && !register
						? button("googleLogin", "Google でログイン", "googleLogin")
						: "") +
					'<label for="accountEmail">' +
					tr("メールアドレス") +
					'</label><input id="accountEmail" name="email" type="email" autocomplete="username" required value="' +
					esc(email) +
					'">' +
					(reset
						? ""
						: '<label for="accountPass">' +
							tr("パスワード") +
							'</label><input id="accountPass" name="password" type="password" autocomplete="' +
							(register ? "new" : "current") +
							'-password" required ' +
							(register
								? 'minlength="8" placeholder="' + tr("8文字以上") + '"'
								: "") +
							">" +
							(register
								? '<label for="again">' +
									tr("パスワード（確認）") +
									'</label><input id="again" type="password" autocomplete="new-password" required>'
								: "")) +
					'<button type="submit" class="primary">' +
					tr(
						reset
							? "再設定メールを送信"
							: register
								? "アカウントを作成"
								: "ログイン",
					) +
					"</button></form>" +
					(register || reset
						? button("backLogin", "ログインに戻る")
						: button("signup", "新規登録") +
							button("forgot", "パスワードを忘れた方"));
		dialog(
			"Rato Lab " + tr("アカウント"),
			'<div id="accountBox"><small>RamyaPaint · Ramya Cloud</small>' +
				controls +
				'<div role="status" id="authStatus">' +
				esc(tr(message)) +
				"</div></div>",
		);
		modal.scrollTop = 0;
		addSupport(modal);
		const status = field("authStatus");
		async function act(action: string, password = "") {
			const controls = Array.from(
				modal.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
					"button,input",
				),
			);
			if (controls[0].disabled) return;
			controls.forEach((c) => (c.disabled = true));
			modal.oncancel = (e) => e.preventDefault();
			status.textContent = "…";
			try {
				const result = await run(action, password);
				if (action === "reset")
					return display("login", "登録済みの場合は再設定メールが届きます");
				if (action === "send")
					return display("verify", "確認メールを送信しました");
				if (action === "logout") email = "";
				await route(result, action);
			} catch (e) {
				status.textContent = tr(reason(e));
			} finally {
				if (status.isConnected) {
					controls.forEach((c) => (c.disabled = false));
					modal.oncancel = null;
				}
			}
		}
		if (verify || retry) {
			click("exitAccount", () => act("logout"));
			if (verify) click("resend", () => act("send"));
			click(verify ? "checkEmail" : "refreshCloud", () => act("refresh"));
			return;
		}
		const read = () => (email = field("accountEmail").value.trim());
		if (register || reset)
			click("backLogin", () => {
				read();
				display("login");
			});
		else {
			if (google) click("googleLogin", () => act("google"));
			click("signup", () => {
				read();
				display("register");
			});
			click("forgot", () => {
				read();
				display("reset");
			});
		}
		field("accountForm").onsubmit = (e) => {
			e.preventDefault();
			read();
			const pass = reset ? "" : field("accountPass").value;
			if (register && pass !== field("again").value) {
				status.textContent = tr("パスワードが一致しません");
				return;
			}
			void act(view, pass);
		};
	}
	async function route(
		state: Awaited<ReturnType<typeof account>>,
		action: string,
	) {
		google = state.google;
		if (!state.email) return display("login");
		email = state.email;
		if (!state.verified) {
			if (action === "register") {
				try {
					await run("send");
					return display("verify", "確認メールを送信しました");
				} catch (e) {
					return display("verify", reason(e));
				}
			}
			return display(
				"verify",
				action === "refresh" ? "メール確認が完了していません" : "",
			);
		}
		try {
			await show(email, logout);
		} catch (e) {
			display("retry", reason(e));
		}
	}
	await route(await run("state"), "state");
}
