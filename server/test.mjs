import express from "express";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { storage } from "./storage.mjs";
import pg from "pg";
// Optional integration run uses a disposable PostgreSQL database.
const real = process.env.RP_TEST_DATABASE;
const schema = "test_" + randomUUID().replaceAll("-", "");
const engine = real
	? new pg.Pool({ connectionString: real, options: "-c search_path=" + schema })
	: new PGlite();
if (real) {
	await engine.query("CREATE SCHEMA " + schema);
	assert.equal(
		(await engine.query("select current_schema() as name")).rows[0].name,
		schema,
	);
}
const db = real
	? engine
	: {
			query: (...args) => engine.query(...args),
			connect: async () => ({ ...db, release() {} }),
		};
const dir = await mkdtemp(join(tmpdir(), "rp-store-"));
const app = express();
const max = 4 * 1024 ** 2;
const { router, cleanup } = await storage(db, dir, max + 10);
const listed = async () =>
	(await readdir(dir, { recursive: true, withFileTypes: true }))
		.filter((x) => x.isFile() && x.name !== ".ramyapaint-store")
		.map((x) => join(x.parentPath, x.name));
app.use((req, res, next) => {
	res.locals.uid = req.get("user");
	next();
});
app.use("/backup", router);
app.use((err, req, res, next) => {
	if (!err.status) console.error(err);
	res.sendStatus(err.status || 500);
});
const server = app.listen(0, "127.0.0.1");
await new Promise((ok) => server.once("listening", ok));
const url = "http://127.0.0.1:" + server.address().port + "/backup";
const hash = (b) => createHash("sha256").update(b).digest("hex");
async function api(path, method = "GET", body, code = 200, user = "A") {
	const binary = Buffer.isBuffer(body);
	const r = await fetch(url + path, {
		method,
		body: binary ? body : JSON.stringify(body),
		headers: {
			user,
			"Content-Type": binary ? "application/octet-stream" : "application/json",
		},
	});
	assert.equal(r.status, code, method + " " + path + " " + r.status);
	return r;
}
const missing = async (keys) => (await api("/missing", "POST", keys)).json();
const put = (b, status = 204) => api("/chunks/" + hash(b), "PUT", b, status);
try {
	const a = Buffer.alloc(max, 9),
		b = Buffer.from("b"),
		c = Buffer.from("c");
	const files = [
		{ name: "document.json", chunks: [hash(a), hash(b)] },
		{ name: "notes.json", chunks: [hash(c)] },
	];
	const commit = async () =>
		(await api("/commit", "POST", { title: "作品", files }, 201)).json();
	await put(a);
	const [path] = await listed();
	const staged = await readFile(path);
	assert.deepEqual(staged, a);
	staged[0] ^= 1;
	await writeFile(path, staged);
	await api("/chunks/" + hash(a), "GET", undefined, 500);
	await writeFile(path, a);
	assert.deepEqual(await missing([hash(a), hash(b), hash(c)]), [
		hash(b),
		hash(c),
	]);
	await api("/commit", "POST", { title: "作品", files }, 409);
	await api("/chunks/" + hash(c), "PUT", b, 422);
	await put(b);
	await put(c);
	await put(a);
	const one = await commit(),
		two = await commit();
	assert.equal((await listed()).length, 2);
	const doc = (await listed()).find((x) => x.includes("/documents/作品_"));
	assert.deepEqual(await readFile(doc), Buffer.concat([a, b]));
	assert.ok((await listed()).some((x) => x.includes("/notes/作品_")));
	assert.deepEqual(await missing([hash(a), hash(b), hash(c)]), []);
	await storage(db, dir, max + 10);
	await cleanup();
	if (real) {
		const copies = await Promise.all(Array.from({ length: 4 }, commit));
		assert.equal((await listed()).length, 2);
		await Promise.all(
			copies.map((x) => api("/" + x.id, "DELETE", undefined, 204)),
		);
	}
	assert.equal((await (await api("")).json()).used, max + 2);
	assert.deepEqual(await (await api("/" + one.id)).json(), files);
	await api("/" + one.id, "GET", undefined, 404, "B");
	await api("/chunks/" + hash(a), "GET", undefined, 404, "B");
	await api("/" + one.id, "DELETE", undefined, 204);
	assert.deepEqual(
		Buffer.from(await (await api("/chunks/" + hash(a))).arrayBuffer()),
		a,
	);
	await put(Buffer.alloc(10), 413);
	await api("/" + two.id, "DELETE", undefined, 204);
	assert.equal((await listed()).length, 0);
	await put(b);
	await db.query("UPDATE rp13_files SET touched=now()-interval '25 hours'");
	await cleanup();
	assert.equal((await listed()).length, 0);
	await api(
		"/commit",
		"POST",
		{
			title: "bad",
			files: [...files, { name: "../bad.jpg", chunks: [hash(a)] }],
		},
		400,
	);
	const x = Buffer.from("hello"),
		y = Buffer.from("world");
	await put(x);
	await put(y);
	const testFiles = [
		{ name: "notes.json", chunks: [hash(x)] },
		{ name: "document.json", chunks: [hash(y)] },
	];
	await api(
		"/commit",
		"POST",
		{
			title: "../../bad",
			files: [
				...testFiles,
				{ name: "assets/" + hash(y) + ".jpg", chunks: [hash(x)] },
			],
		},
		422,
	);
	assert.equal((await listed()).length, 2);
	assert.ok((await listed()).every((n) => n.endsWith(".bin")));
	const rev = await (
		await api("/commit", "POST", { title: "../../桜", files: testFiles }, 201)
	).json();
	assert.ok((await listed()).every((n) => n.startsWith(join(dir, "A") + "/")));
	await api("/" + rev.id, "DELETE", undefined, 404, "B");
	await api("/" + rev.id, "DELETE", undefined, 204);
	if (real) {
		const large = await storage(db, dir);
		const stress = express();
		stress.use(
			"/backup",
			(req, res, next) => {
				res.locals.uid = "load";
				next();
			},
			large.router,
		);
		const http = stress.listen(0, "127.0.0.1");
		await new Promise((ok) => http.once("listening", ok));
		const url = "http://127.0.0.1:" + http.address().port + "/backup";
		let bytesSent = 0;
		async function call(route, body) {
			const binary = Buffer.isBuffer(body);
			if (binary) bytesSent += body.length;
			const r = await fetch(url + route, {
				method: binary ? "PUT" : "POST",
				headers: {
					"Content-Type": binary
						? "application/octet-stream"
						: "application/json",
				},
				body: binary ? body : JSON.stringify(body),
			});
			assert.ok(r.ok, route + " " + r.status);
			return r;
		}
		try {
			const files = [];
			async function add(name, b) {
				const chunks = [];
				for (let offset = 0; offset < b.length; offset += max) {
					const slice = b.subarray(offset, offset + max);
					const key = hash(slice);
					await call("/chunks/" + key, slice);
					chunks.push(key);
				}
				files.push({ name, chunks });
			}
			for (let i = 0; i < 10; i++) {
				const b = Buffer.alloc(10 * 1024 ** 2);
				for (let j = 0; j < 3; j++) b[j * max] = i * 3 + j;
				await add("assets/" + hash(b) + ".jpg", b);
			}
			await add("document.json", Buffer.from("{}"));
			await add("thumbnail.webp", Buffer.from("preview"));
			await add("notes.json", Buffer.from('{"plain":"A"}'));
			const post = async () =>
				(await call("/commit", { title: "負荷確認", files })).json();
			const first = await post();
			const before = await listed();
			assert.equal(before.length, 13);
			files.pop();
			bytesSent = 0;
			assert.deepEqual(
				await (
					await call(
						"/missing",
						files.flatMap((f) => f.chunks),
					)
				).json(),
				[],
			);
			await add("notes.json", Buffer.from('{"plain":"B"}'));
			const second = await post();
			const after = await listed();
			assert.equal(after.length, 14);
			assert.ok(before.every((path) => after.includes(path)));
			assert.equal(bytesSent, 13);
			assert.equal(after.filter((p) => p.includes("/assets/")).length, 10);
			assert.equal(after.filter((p) => p.includes("/thumbnails/")).length, 1);
			for (const id of [first.id, second.id]) {
				assert.equal(
					(await fetch(url + "/" + id, { method: "DELETE" })).status,
					204,
				);
				if (id === first.id) assert.equal((await listed()).length, 13);
			}
			assert.equal((await listed()).length, 0);
			console.log(
				"100 MiB synthetic assets, note-only binary PUT bytes",
				bytesSent,
				"files",
				before.length,
				after.length,
			);
		} finally {
			http.close();
		}
	}
	await db.query("CREATE TABLE rp_backups (id int)");
	await db.query("INSERT INTO rp_backups VALUES(1)");
	await assert.rejects(storage(db, dir), /Legacy/);
	await db.query("DELETE FROM rp_backups");
	await writeFile(join(dir, ".ramyapaint-store"), "other");
	await assert.rejects(storage(db, dir), /Wrong uploads/);
	console.log(
		"chunk resume, integrity, quota, isolation, reference cleanup and TTL OK",
	);
} finally {
	server.close();
	if (real) {
		await engine.query("DROP SCHEMA " + schema + " CASCADE");
		await engine.end();
	} else await engine.close();
	await rm(dir, { recursive: true, force: true });
}
