// Exercise the production client and storage router without Firebase credentials.
import { build } from "esbuild";
import { storage } from "../server/storage.mjs";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const requireServer = createRequire(
	new URL("../server/package.json", import.meta.url),
);
const express = requireServer("express");
const { PGlite } = requireServer("@electric-sql/pglite");
const result = await build({
	stdin: {
		contents:
			'export * from "./src/cloud";export * from "./src/assets";export * from "./src/archive"',
		resolveDir: process.cwd(),
	},
	platform: "node",
	format: "esm",
	bundle: true,
	write: false,
	define: { FIREBASE: "{}" },
	plugins: [
		{
			name: "mock-auth",
			setup(b) {
				b.onResolve({ filter: /^firebase\// }, (args) => ({
					path: args.path,
					namespace: "mock",
				}));
				b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
					contents:
						'export const initializeApp=()=>({}),createUserWithEmailAndPassword=()=>{},signInWithEmailAndPassword=()=>{},sendEmailVerification=()=>{},sendPasswordResetEmail=()=>{},getAuth=()=>({authStateReady:async()=>{},currentUser:{email:"test@example.org",emailVerified:true,getIdToken:async()=>"ok"}}),setPersistence=()=>Promise.resolve(),browserSessionPersistence={},signOut=()=>{},signInWithPopup=()=>{},GoogleAuthProvider=class{};',
				}));
			},
		},
	],
});
const client = await import(
	"data:text/javascript;base64," +
		Buffer.from(result.outputFiles[0].contents).toString("base64")
);
const db = new PGlite(),
	dir = await mkdtemp(join(tmpdir(), "rp-test-")),
	app = express();
const root = {
	query: (...args) => db.query(...args),
	connect: () => ({ ...root, release() {} }),
};
const { router } = await storage(root, dir);
app.use(
	"/backup",
	(req, res, next) => {
		res.locals.uid = "one";
		next();
	},
	router,
);
const server = app.listen(0, "127.0.0.1");
await new Promise((ok) => server.once("listening", ok));
const real = global.fetch,
	puts = [];
let interrupted = true;
global.fetch = async (path, init) => {
	if (init.method === "PUT") {
		if (interrupted && puts.length === 3) throw new TypeError("offline");
		puts.push(path);
	}
	return real("http://127.0.0.1:" + server.address().port + path, init);
};
try {
	const bytes = new Uint8Array(4 * 1024 * 1024 + 12);
	bytes[0] = 13;
	const assetId = await client.addAsset(
		new Blob([bytes], { type: "image/png" }),
	);
	const photo = {
		kind: "photo",
		assetId,
		pts: [
			[0, 0, 1],
			[60, 60, 1],
		],
		size: 1,
		alpha: 1,
		color: "#123456",
	};
	const w = {
		id: "sample",
		format: 2,
		title: "Title",
		book: "",
		tags: "",
		note: null,
		plain: "Note",
		thumb: "",
		w: 100,
		h: 100,
		pages: [{ paper: "白紙", layers: [{ items: [photo, photo] }] }],
	};
	const noop = () => {};
	await assert.rejects(client.upload(w, noop), /offline/);
	interrupted = false;
	await client.upload(w, noop);
	assert.equal(puts.length, 4);
	assert.equal(new Set(puts).size, 4);
	w.plain = "Updated";
	await client.upload(w, noop);
	assert.equal(puts.length, 5);
	const { rows } = await (await client.backup()).json();
	assert.deepEqual(await client.fetchWork(rows[0].id), w);
	assert.equal((await client.fetchWork(rows[1].id)).plain, "Note");
	console.log(
		"Client/server: interrupted 4 MiB+ upload resumed, 1 changed note chunk sent, both revisions restored",
	);
} finally {
	global.fetch = real;
	server.close();
	await db.close();
	await rm(dir, { recursive: true, force: true });
}
