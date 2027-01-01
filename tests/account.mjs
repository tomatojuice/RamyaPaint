import openEditor from "./open-editor.cjs";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const result = await build({
	entryPoints: ["src/main.ts"],
	bundle: true,
	write: false,
	define: {
		CLOUD: "true",
		brushes: "{}",
		FIREBASE:
			'{"apiKey":"fake","appId":"demo","projectId":"paint-demo","authDomain":"auth.example.org"}',
	},
});
const browser = await chromium.launch({
	executablePath: process.env.CHROME,
	args: ["--no-sandbox", "--disable-gpu"],
});
try {
	const p = await browser.newPage({
		locale: "ja-JP",
		serviceWorkers: "block",
		viewport: { width: 375, height: 760 },
	});
	p.setDefaultTimeout(9000);
	const email = "demo@example.org",
		pw = "DemoPassword12!";
	let verified = false,
		reset = false,
		sent = 0,
		requests = 0,
		created = 0;
	const errors = [];
	p.on("pageerror", (e) => errors.push(e.message));
	await p.route("**/*", async (r) => {
		const u = new URL(r.request().url()),
			path = u.pathname;
		if (u.hostname === "paint.test") {
			if (path === "/app.js")
				return r.fulfill({
					contentType: "text/javascript",
					body: result.outputFiles[0].text,
				});
			if (path === "/backup") {
				requests++;
				assert.ok(verified);
				return r.fulfill({ json: { used: 0, rows: [] } });
			}
			return r.fulfill({
				path: resolve("dist", path === "/" ? "index.html" : path.slice(1)),
			});
		}
		const reply = (json) =>
			r.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
		if (
			u.hostname === "identitytoolkit.googleapis.com" ||
			u.hostname === "securetoken.googleapis.com"
		) {
			const token = {
				idToken: "fake",
				refreshToken: "demo",
				expiresIn: "3600",
				localId: "one",
				email,
			};
			if (path.endsWith(":signUp")) created++;
			if (path.endsWith(":sendOobCode")) {
				const req = r.request().postDataJSON();
				if (req.requestType === "PASSWORD_RESET") reset = true;
				if (req.requestType === "VERIFY_EMAIL") sent++;
				return reply({ email });
			}
			if (path.endsWith(":lookup"))
				return reply({
					users: [
						{
							localId: "one",
							email,
							emailVerified: verified,
							passwordHash: "dummy",
							providerUserInfo: [
								{ providerId: "password", email, rawId: "one" },
							],
						},
					],
				});
			if (path.endsWith("/token"))
				return reply({
					access_token: "fake",
					refresh_token: "demo",
					expires_in: "3600",
				});
			return reply(token);
		}
		await r.abort();
	});
	await p.goto("https://paint.test/");
	await openEditor(p);
	const click = (id) => p.click("#" + id);
	const submit = () => p.click("#accountForm button[type=submit]");
	await click("cloud");
	await click("signup");
	await p.fill("#accountEmail", email);
	await p.fill("#accountPass", pw);
	await p.fill("#again", pw + "x");
	await submit();
	await p.getByText("パスワードが一致しません").waitFor();
	assert.equal(created, 0);
	await p.fill("#again", pw);
	await submit();
	await p.waitForSelector("#checkEmail");
	assert.equal(sent, 1);
	assert.equal(requests, 0);
	await click("resend");
	await p.waitForFunction(() => !document.querySelector("#resend").disabled);
	assert.equal(sent, 2);
	verified = true;
	await click("checkEmail");
	await p.waitForSelector("#upload");
	assert.equal(requests, 1);
	await click("logout");
	await p.waitForSelector("dialog", { state: "hidden" });
	await click("cloud");
	await click("forgot");
	await p.fill("#accountEmail", email);
	await submit();
	await p.waitForSelector("#accountPass");
	assert.ok(reset);
	await p.fill("#accountPass", pw);
	await submit();
	await p.waitForSelector("#upload");
	assert.equal(requests, 2);
	assert.deepEqual(errors, []);
	console.log("Web account flows with local Firebase API fixtures passed");
	const embedded = JSON.parse(
		readFileSync("native/html.ts", "utf8").slice("export default ".length),
	);
	const m = await browser.newPage({
		locale: "ja-JP",
		viewport: { width: 360, height: 730 },
	});
	m.setDefaultTimeout(7000);
	await m.setContent(
		embedded.replace(
			"<head>",
			`<head><script>
 let currentWork; window.paintAccount=true;
 window.ReactNativeWebView={postMessage(raw){
 const q=JSON.parse(raw);
 if (q.action==="account")window.reply(q.id,JSON.stringify({email:q.key==="login"?"demo@example.org":"",verified:true,google:true}));
 else if(q.action==="backup")window.reply(q.id,JSON.stringify({status:200,data:btoa('{"rows":[],"used":0}')}));
 else if(q.action==="put"){currentWork=JSON.parse(q.data).doc.meta;window.reply(q.id,null);}
 else if(q.action==="all")window.reply(q.id,JSON.stringify(currentWork?[currentWork]:[]));
 else if(q.action==="missing")window.reply(q.id,"[]");
 else if(q.id)window.reply(q.id,null);
 }}</script>`,
		),
	);
	await openEditor(m);
	await m.click("#cloud");
	await m.fill("#accountEmail", email);
	await m.fill("#accountPass", pw);
	await m.click("#accountForm button[type=submit]");
	await m.waitForSelector("#upload");
	console.log(
		"Mobile embedded login and backup list with simulated native bridge passed",
	);
} finally {
	await browser.close();
}
