import { generate } from "./src/seo/seo.mjs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";
const guide = read("src/guide.html", "utf8");
import * as icons from "lucide";

import { build } from "esbuild";
import {
	readFileSync as read,
	writeFileSync as write,
	readdirSync,
	mkdirSync,
} from "node:fs";
const readJSON = (file) =>
	JSON.parse(read("src/i18n/" + file + ".json", "utf8"));
const guideTranslations = readJSON("help");
const keys = Object.keys(readJSON("locales/ja")).sort();
for (const lang of ["en", "zh-CN", "ko", "es", "pt-BR", "hi", "ru"]) {
	const table = readJSON("locales/" + lang);
	const entries = guideTranslations[lang];
	if (
		JSON.stringify(Object.keys(table).sort()) !== JSON.stringify(keys) ||
		keys.some((k) => !table[k]?.trim())
	)
		throw Error("Incomplete translation: " + lang);
	if (
		entries?.length !== guide.split("<details>").length ||
		entries.some((t) => !t.trim())
	)
		throw Error("Incomplete help: " + lang);
}
const brushes = Object.fromEntries(
	readdirSync("src/brush")
		.filter((f) => f.endsWith(".png"))
		.map((f) => [
			f.slice(6, -4),
			"data:image/png;base64," + read("src/brush/" + f).toString("base64"),
		]),
);
// Only switch after DNS, Firebase Hosting and OAuth redirect registration are ready.
const publicConfig = process.env.PAINT_FIREBASE
	? JSON.parse(process.env.PAINT_FIREBASE)
	: null;
if (publicConfig) {
	for (const field of ["apiKey", "appId", "projectId", "authDomain"]) {
		if (typeof publicConfig[field] !== "string" || !publicConfig[field].trim())
			throw Error("Missing web config field " + field);
	}
	if (publicConfig.private_key || publicConfig.client_email)
		throw Error("Use a public Firebase Web configuration only");
	if (process.env.PAINT_AUTH_DOMAIN) {
		if (process.env.PAINT_AUTH_DOMAIN !== "auth.ratolab.uk")
			throw Error("Unexpected PAINT_AUTH_DOMAIN");
		publicConfig.authDomain = process.env.PAINT_AUTH_DOMAIN;
	}
}
const cloud = publicConfig ? JSON.stringify(publicConfig) : undefined;
const bundle = (mobile = false) =>
	build({
		plugins: mobile
			? [
					{
						name: "embedded-account",
						setup(b) {
							b.onResolve({ filter: /^\.\/identity$/ }, () => ({
								path: process.cwd() + "/src/mobileIdentity.ts",
							}));
						},
					},
				]
			: [],
		entryPoints: ["src/main.ts"],
		bundle: true,
		metafile: true,
		minify: true,
		legalComments: "inline",
		write: false,
		define: {
			CLOUD: String(mobile || Boolean(cloud)),
			FIREBASE: cloud || "{}",
			brushes: JSON.stringify(brushes),
		},
	});
const result = await bundle();
const js = result.outputFiles[0].text;
const packages = new Set(
	Object.keys(result.metafile.inputs)
		.map((x) => x.match(/^node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0])
		.filter(Boolean),
);
let notices = "";
for (const dir of packages) {
	const name = readdirSync(dir).find((f) =>
		/^licen[cs]e(\.(txt|md))?$/i.test(f),
	);
	if (name)
		notices += dir.slice(13) + "\n" + read(dir + "/" + name, "utf8") + "\n";
}

const template = (name) =>
	read("src/" + name + ".html", "utf8")
		.replace(/<!--\s*guide\s*-->/, () => guide)
		.replace(/<!--\s*icon:(\w+)\s*-->/g, (_, key) => {
			const children = icons[key]
				.map(
					([tag, attrs]) =>
						"<" +
						tag +
						" " +
						Object.entries(attrs)
							.map(([k, v]) => k + '="' + v + '"')
							.join(" ") +
						"/>",
				)
				.join("");
			return (
				'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
				children +
				"</svg>"
			);
		});
const index = template("index");
const links = /<link\s+rel="stylesheet"\s+href="\.\/([\w.-]+)"\s*\/?>/g;
const styles = new Map(
	readdirSync("src/styles")
		.filter((f) => f.endsWith(".css"))
		.map((f) => [f, read("src/styles/" + f, "utf8")]),
);
const meta =
	'<link rel="manifest" href="./manifest.webmanifest"><link rel="apple-touch-icon" href="./icon-180.png"><link rel="icon" href="./icon-192.png"><meta name="theme-color" content="#fff7fa">';
const files = [];
mkdirSync("dist", { recursive: true });
const publish = (name, content) => {
	mkdirSync(dirname("dist/" + name), { recursive: true });
	write("dist/" + name, content);
	files.push(name);
};
await generate({publish,index,help: template("help"),guide,meta,guideTranslations});
for (const [file, content] of styles) publish(file, content);
publish("app.js", js + "\n/*!\n" + notices.replaceAll("*/", "* /") + "\n*/");
const help = await build({
	entryPoints: ["src/help.ts"],
	bundle: true,
	minify: true,
	write: false,
});
publish("help.js", help.outputFiles[0].text);
for (const file of readdirSync("src/pwa").filter((file) => file !== "sw.js"))
	publish(file, read("src/pwa/" + file));
const sw = read("src/pwa/sw.js", "utf8");
const version = createHash("sha256").update(sw);
for (const file of files) version.update(read("dist/" + file));
write(
	"dist/sw.js",
	sw
		.replace("__FILES__", JSON.stringify(files.filter(f=>!["robots.txt","sitemap.xml"].includes(f)).map(f=>f.replace(/index\.html$/,""))))
		.replace("__VERSION__", version.digest("hex").slice(0, 20)),
);

// Only the downloadable document and the embedded WebView need inline assets.
if (!cloud) {
	const embed = (js) =>
		index
			.replace(links, (_, file) => "<style>" + styles.get(file) + "</style>")
			.replace(
				'<script src="./app.js"></script>',
				() =>
					"<script>" +
					js.replace(/<\/script/gi, "<\\/script") +
					"</script><pre hidden>" +
					notices.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
					"</pre>",
			);
	const portable = embed(js);
	if (
		portable.includes('src="./app.js"') ||
		portable.includes('rel="stylesheet"')
	)
		throw Error("単体版に外部参照が残っています");
	mkdirSync("standalone", { recursive: true });
	write("standalone/RamyaPaint.html", portable);
	write(
		"native/html.ts",
		"export default " +
			JSON.stringify(embed((await bundle(true)).outputFiles[0].text)),
	);
}
