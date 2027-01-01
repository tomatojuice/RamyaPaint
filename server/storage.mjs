import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
	open,
	opendir,
	link,
	mkdir,
	rm,
	rename,
	readdir,
	stat,
	readFile,
	writeFile,
} from "node:fs/promises";
import { join, extname } from "node:path";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import express from "express";
const MB = 1024 ** 2,
	day = 86400000,
	digest = /^[0-9a-f]{64}$/,
	uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function check(ok, status = 400) {
	if (!ok) throw Object.assign(Error("Invalid backup request"), { status });
}
function validHashes(list) {
	check(
		Array.isArray(list) &&
			list.length > 0 &&
			list.length <= 1100 &&
			list.every((x) => typeof x === "string" && digest.test(x)),
	);
}
function validate(files) {
	check(Array.isArray(files) && files.length <= 1024);
	const names = new Set(),
		keys = [];
	for (const f of files) {
		check(
			typeof f?.name === "string" &&
				/^(document\.json|notes\.json|thumbnail\.(png|webp)|assets\/[0-9a-f]{64}\.(jpg|png|webp))$/.test(
					f.name,
				) &&
				!names.has(f.name),
		);
		names.add(f.name);
		validHashes(f.chunks);
		check(f.chunks.length <= (f.name.endsWith(".json") ? 16 : 8));
		keys.push(...f.chunks);
	}
	check(names.has("document.json") && names.has("notes.json"));
	validHashes(keys);
	return keys;
}
const block = 4 * MB;
const sha = (data) => createHash("sha256").update(data).digest("hex");
const folder = (uid) =>
	/^[A-Za-z0-9_-]{1,128}$/.test(uid) ? uid : "~" + sha(uid);
const categories = ["assets", "documents", "notes", "thumbnails", ".incoming"];
function describe(f) {
	const category = f.name.startsWith("assets/")
		? "assets"
		: f.name === "notes.json"
			? "notes"
			: f.name.split(".")[0] + "s";
	const ext = extname(f.name);
	return { category, ext, token: sha(JSON.stringify([f.name, f.chunks])) };
}
// Only generated names are passed to the filesystem. A reused file retains its first title.
function label(title) {
	return Array.from(
		title
			.normalize("NFC")
			.replace(/[^\p{L}\p{N} _-]/gu, "_")
			.trim() || "無題",
	)
		.slice(0, 32)
		.join("");
}
async function readPart(dir, row) {
	check(row && row.bytes > 0 && row.bytes <= block, 500);
	const handle = await open(join(dir, row.path), "r");
	try {
		const data = Buffer.allocUnsafe(row.bytes);
		let n = 0;
		while (n < data.length) {
			const { bytesRead } = await handle.read(
				data,
				n,
				data.length - n,
				row.pos + n,
			);
			check(bytesRead, 500);
			n += bytesRead;
		}
		check(sha(data) === row.hash, 500);
		return data;
	} finally {
		await handle.close();
	}
}
export async function storage(db, dir, quota = 2 * 1024 ** 3) {
	await mkdir(dir, { recursive: true, mode: 0o700 });
	// Never modify v12 rows or its encrypted volume.
	if (
		(await db.query("SELECT to_regclass('rp_backups') AS old")).rows[0].old &&
		(await db.query("SELECT 1 FROM rp_backups LIMIT 1")).rowCount
	)
		throw Error(
			"Legacy backups still exist. Keep v12 or use a separate database and uploads directory.",
		);
	for (const sql of [
		"CREATE TABLE IF NOT EXISTS rp13_store(id uuid PRIMARY KEY, singleton boolean UNIQUE DEFAULT true CHECK(singleton))",
		"CREATE TABLE IF NOT EXISTS rp13_history(owner text,id uuid,title text NOT NULL,created timestamptz DEFAULT now(),files jsonb NOT NULL, PRIMARY KEY(owner,id))",
		"CREATE TABLE IF NOT EXISTS rp13_files(owner text,token text,path text UNIQUE NOT NULL,bytes int NOT NULL,staged boolean NOT NULL,touched timestamptz DEFAULT now(), PRIMARY KEY(owner,token))",
		"CREATE TABLE IF NOT EXISTS rp13_parts(owner text,token text,hash text,pos int,bytes int NOT NULL,PRIMARY KEY(owner,token,pos),FOREIGN KEY(owner,token) REFERENCES rp13_files ON DELETE CASCADE)",
		"CREATE INDEX IF NOT EXISTS rp13_lookup ON rp13_parts(owner,hash)",
		"CREATE TABLE IF NOT EXISTS rp13_links(owner text,id uuid,token text, PRIMARY KEY(owner,id,token),FOREIGN KEY(owner,id) REFERENCES rp13_history ON DELETE CASCADE,FOREIGN KEY(owner,token) REFERENCES rp13_files)",
		"CREATE INDEX IF NOT EXISTS rp13_usage ON rp13_links(owner,token)",
		"CREATE INDEX IF NOT EXISTS rp13_expiry ON rp13_files(touched) WHERE staged",
	])
		await db.query(sql);
	const marker = join(dir, ".ramyapaint-store");
	let store = (await db.query("SELECT id FROM rp13_store")).rows[0]?.id;
	if (!store) {
		if ((await readdir(dir)).length)
			throw Error("Expected an empty uploads folder for a new store");
		store = randomUUID();
		await writeFile(marker, store, { flag: "wx", mode: 0o600 });
		await db.query("INSERT INTO rp13_store(id) VALUES($1)", [store]);
	}
	if ((await readFile(marker, "utf8")) !== store)
		throw Error("Wrong uploads directory for this database");
	// Serialize metadata changes per user only. No client uploads during the lock.
	async function locked(uid, fn) {
		const c = await db.connect();
		try {
			await c.query("BEGIN");
			await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [uid]);
			const result = await fn(c);
			await c.query("COMMIT");
			return result;
		} catch (e) {
			await c.query("ROLLBACK");
			throw e;
		} finally {
			c.release();
		}
	}
	async function used(c, uid) {
		return Number(
			(
				await c.query(
					"SELECT coalesce(sum(bytes),0) AS n FROM rp13_files WHERE owner=$1",
					[uid],
				)
			).rows[0].n,
		);
	}
	const remove = async (rows) => {
		for (const { path } of rows)
			await rm(join(dir, path), { force: true }).catch((e) =>
				console.error("Deferred file removal", e.code),
			);
	};
	async function cleanup() {
		const expired = "staged AND touched<now()-interval '24 hours'";
		for (const { owner } of (
			await db.query("SELECT DISTINCT owner FROM rp13_files WHERE " + expired)
		).rows) {
			const dead = await locked(owner, (c) =>
				c.query(
					"DELETE FROM rp13_files WHERE owner=$1 AND " +
						expired +
						" RETURNING path",
					[owner],
				),
			);
			await remove(dead.rows);
		}
		// Crash recovery: only generated files older than a day, batched DB checks.
		async function sweep(batch) {
			const live = new Set(
				(
					await db.query(
						"SELECT path FROM rp13_files WHERE path=ANY($1::text[])",
						[batch],
					)
				).rows.map((x) => x.path),
			);
			for (const path of batch)
				if (!live.has(path)) {
					const info = await stat(join(dir, path)).catch(() => null);
					if (info && info.ctimeMs < Date.now() - day) await remove([{ path }]);
				}
		}
		for await (const entry of await opendir(dir)) {
			if (!entry.isDirectory()) continue;
			const batch = [];
			for (const category of categories) {
				const rel = join(entry.name, category);
				const entries = await opendir(join(dir, rel)).catch((e) => {
					if (e.code === "ENOENT") return null;
					throw e;
				});
				if (!entries) continue;
				for await (const item of entries) {
					if (
						!item.isFile() ||
						!/^([^/]+_)?[a-f0-9-]{36}\.(part|bin|jpg|webp|png|json)(\.part)?$/.test(
							item.name,
						)
					)
						continue;
					batch.push(join(rel, item.name));
					if (batch.length === 500) await sweep(batch.splice(0));
				}
			}
			if (batch.length) await sweep(batch);
		}
	}
	async function lookup(c, uid, keys) {
		const { rows } = await c.query(
			"SELECT DISTINCT ON(p.hash) p.hash,p.bytes,p.pos,f.path FROM rp13_parts p JOIN rp13_files f USING(owner,token) WHERE p.owner=$1 AND p.hash=ANY($2::text[]) ORDER BY p.hash,f.staged",
			[uid, keys],
		);
		return new Map(rows.map((r) => [r.hash, r]));
	}
	// Limit simultaneous bodies and assemblies on a small host. Avoid a queue of buffered requests.
	let inFlight = 0;
	const router = express.Router();
	router.use((req, res, next) => {
		if (!req.path.startsWith("/chunks/") && req.path !== "/commit")
			return next();
		if (inFlight >= 8) return res.set("Retry-After", "2").sendStatus(429);
		inFlight++;
		res.once("close", () => {
			inFlight--;
		});
		next();
	});
	router.use(express.json({ limit: "256kb" }));
	router.get("/", async (req, res) => {
		const uid = res.locals.uid;
		const { rows } = await db.query(
			"SELECT id,title,created FROM rp13_history WHERE owner=$1 ORDER BY created DESC",
			[uid],
		);
		res.json({ rows, used: await used(db, uid) });
	});
	router.post("/missing", async (req, res) => {
		validHashes(req.body);
		const uid = res.locals.uid;
		const found = await locked(uid, async (c) => {
			await c.query(
				"UPDATE rp13_files SET touched=now() WHERE owner=$1 AND staged AND token=ANY($2::text[])",
				[uid, req.body],
			);
			return lookup(c, uid, req.body);
		});
		res.json(req.body.filter((x) => !found.has(x)));
	});
	router.put("/chunks/:key", async (req, res) => {
		const key = req.params.key,
			uid = res.locals.uid;
		check(digest.test(key) && req.is("application/octet-stream"));
		check(Number(req.headers["content-length"] || 0) <= block, 413);
		const rel = join(folder(uid), ".incoming", randomUUID() + ".bin");
		const dest = join(dir, rel),
			tmp = dest.slice(0, -4) + ".part";
		await mkdir(join(dir, folder(uid), ".incoming"), {
			recursive: true,
			mode: 0o700,
		});
		const hash = createHash("sha256");
		let bytes = 0;
		const guard = new Transform({
			transform(data, enc, next) {
				bytes += data.length;
				if (bytes > block)
					return next(Object.assign(Error("Chunk too large"), { status: 413 }));
				hash.update(data);
				next(null, data);
			},
		});
		try {
			await pipeline(
				req,
				guard,
				createWriteStream(tmp, { flags: "wx", mode: 0o600, flush: true }),
			);
			check(bytes && hash.digest("hex") === key, 422);
			await locked(uid, async (c) => {
				if ((await lookup(c, uid, [key])).size) {
					await c.query(
						"UPDATE rp13_files SET touched=now() WHERE owner=$1 AND staged AND token=$2",
						[uid, key],
					);
					return;
				}
				check((await used(c, uid)) + bytes <= quota, 413);
				check(
					Number(
						(
							await c.query(
								"SELECT count(*) AS n FROM rp13_files WHERE owner=$1 AND staged",
								[uid],
							)
						).rows[0].n,
					) < 2200,
					413,
				);
				await rename(tmp, dest);
				await c.query(
					"INSERT INTO rp13_files(owner,token,path,bytes,staged) VALUES($1,$2,$3,$4,true)",
					[uid, key, rel, bytes],
				);
				await c.query("INSERT INTO rp13_parts VALUES($1,$2,$2,0,$3)", [
					uid,
					key,
					bytes,
				]);
			});
			res.sendStatus(204);
		} finally {
			await rm(tmp, { force: true });
		}
	});
	async function materialize(uid, title, item, parts) {
		const { category, ext, file } = item;
		const base = join(folder(uid), category);
		await mkdir(join(dir, base), { recursive: true, mode: 0o700 });
		const rel = join(base, label(title) + "_" + randomUUID() + ext),
			dest = join(dir, rel);
		const source = file.chunks.map((k) => parts.get(k));
		const expected = category === "assets" ? file.name.slice(7, 71) : null;
		if (source.length === 1 && source[0].path.endsWith(".bin")) {
			check(!expected || expected === source[0].hash, 422);
			await readPart(dir, source[0]);
			await link(join(dir, source[0].path), dest);
		} else {
			const full = createHash("sha256");
			async function* stream() {
				for (const row of source) {
					const buf = await readPart(dir, row);
					full.update(buf);
					yield buf;
				}
				if (expected) check(full.digest("hex") === expected, 422);
			}
			const tmp = dest + ".part";
			try {
				await pipeline(
					stream(),
					createWriteStream(tmp, { flags: "wx", mode: 0o600, flush: true }),
				);
				await rename(tmp, dest);
			} finally {
				await rm(tmp, { force: true });
			}
		}
		return rel;
	}
	router.post("/commit", async (req, res) => {
		const { files, title } = req.body || {},
			all = validate(files),
			keys = [...new Set(all)],
			uid = res.locals.uid,
			id = randomUUID();
		check(typeof title === "string");
		const items = files.map((file) => ({ ...describe(file), file }));
		const tokens = items.map((x) => x.token);
		const dead = await locked(uid, async (c) => {
			const parts = await lookup(c, uid, keys);
			check(parts.size === keys.length, 409);
			for (const file of files)
				check(
					file.chunks.slice(0, -1).every((k) => parts.get(k).bytes === block),
					422,
				);
			check(all.reduce((n, k) => n + parts.get(k).bytes, 0) <= 256 * MB, 413);
			check(
				Number(
					(
						await c.query(
							"SELECT count(*) AS n FROM rp13_history WHERE owner=$1",
							[uid],
						)
					).rows[0].n,
				) < 2000,
				413,
			);
			const existing = new Set(
				(
					await c.query(
						"SELECT token FROM rp13_files WHERE owner=$1 AND NOT staged AND token=ANY($2::text[])",
						[uid, tokens],
					)
				).rows.map((x) => x.token),
			);
			const fresh = [];
			for (const item of items) {
				if (existing.has(item.token)) continue;
				existing.add(item.token);
				item.bytes = item.file.chunks.reduce(
					(sum, k) => sum + parts.get(k).bytes,
					0,
				);
				fresh.push(item);
			}
			const staged = await c.query(
				"DELETE FROM rp13_files WHERE owner=$1 AND staged AND token=ANY($2::text[]) RETURNING path",
				[uid, keys],
			);
			check(
				(await used(c, uid)) + fresh.reduce((n, x) => n + x.bytes, 0) <= quota,
				413,
			);
			const created = [];
			try {
				for (const item of fresh) {
					const path = await materialize(uid, title, item, parts);
					created.push({ path });
					await c.query(
						"INSERT INTO rp13_files(owner,token,path,bytes,staged) VALUES($1,$2,$3,$4,false)",
						[uid, item.token, path, item.bytes],
					);
					const sizes = item.file.chunks.map((k) => parts.get(k).bytes);
					let offset = 0;
					const positions = sizes.map((size) => {
						const n = offset;
						offset += size;
						return n;
					});
					await c.query(
						"INSERT INTO rp13_parts SELECT $1,$2,* FROM unnest($3::text[],$4::int[],$5::int[])",
						[uid, item.token, item.file.chunks, positions, sizes],
					);
				}
				await c.query(
					"INSERT INTO rp13_history(owner,id,title,files) VALUES($1,$2,$3,$4)",
					[
						uid,
						id,
						Array.from(title).slice(0, 100).join(""),
						JSON.stringify(files.map(({ name, chunks }) => ({ name, chunks }))),
					],
				);
				await c.query(
					"INSERT INTO rp13_links SELECT $1,$2,unnest($3::text[])",
					[uid, id, [...existing]],
				);
				return staged.rows;
			} catch (err) {
				await remove(created);
				throw err;
			}
		});
		await remove(dead);
		res.status(201).json({ id });
	});
	router.get("/chunks/:key", async (req, res) => {
		const key = req.params.key;
		check(digest.test(key));
		const part = (await lookup(db, res.locals.uid, [key])).get(key);
		check(part, 404);
		res.type("application/octet-stream").send(await readPart(dir, part));
	});
	router.get("/:id", async (req, res) => {
		check(uuid.test(req.params.id));
		const { rows } = await db.query(
			"SELECT files FROM rp13_history WHERE owner=$1 AND id=$2",
			[res.locals.uid, req.params.id],
		);
		check(rows.length, 404);
		res.json(rows[0].files);
	});
	router.delete("/:id", async (req, res) => {
		const uid = res.locals.uid,
			id = req.params.id;
		check(uuid.test(id));
		const dead = await locked(uid, async (c) => {
			const { rows } = await c.query(
				"SELECT token FROM rp13_links WHERE owner=$1 AND id=$2",
				[uid, id],
			);
			check(rows.length, 404);
			await c.query("DELETE FROM rp13_history WHERE owner=$1 AND id=$2", [
				uid,
				id,
			]);
			return c.query(
				"DELETE FROM rp13_files f WHERE owner=$1 AND token=ANY($2::text[]) AND NOT EXISTS(SELECT 1 FROM rp13_links l WHERE l.owner=f.owner AND l.token=f.token) RETURNING path",
				[uid, rows.map((x) => x.token)],
			);
		});
		await remove(dead.rows);
		res.sendStatus(204);
	});
	return { router, cleanup };
}
