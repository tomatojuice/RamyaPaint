import { requestBackup } from "./identity";
export async function backup(path = "", method = "GET", body?: Blob) {
	const res = await requestBackup(path, method, body).catch((err) => {
		if (err.name === "TimeoutError" || err.message === "network")
			throw new Temporary("通信できませんでした");
		throw err;
	});
	if (res.status >= 500 || res.status === 429)
		throw new Temporary("通信できませんでした");
	if (!res.ok)
		throw Error(
			res.status === 413
				? "容量または件数の上限です"
				: res.status === 403
					? "このアカウントではクラウドを利用できません"
					: "通信できませんでした",
		);
	return res;
}

import { hash } from "./assets";
import { filesFor, fromFiles, maxSize } from "./archive";
import type { Work } from "./model";
const block = 4 * 1024 * 1024;
type Part = { name: string; chunks: string[] };
async function post(route: string, value: unknown) {
	return backup(
		route,
		"POST",
		new Blob([JSON.stringify(value)], { type: "application/json" }),
	);
}
async function retry(fn: () => Promise<Response>) {
	for (let n = 0; ; n++) {
		try {
			return await fn();
		} catch (e) {
			if (n === 2 || (!(e instanceof TypeError) && !(e instanceof Temporary)))
				throw e;
			await new Promise((r) => setTimeout(r, 500 * 2 ** n));
		}
	}
}
class Temporary extends Error {}
export async function upload(
	w: Work,
	progress: (sent: number, total: number) => void,
) {
	const files: Part[] = [],
		parts = new Map<string, Blob>(),
		title = w.title;
	for (const [name, b] of filesFor(w)) {
		const chunks: string[] = [];
		for (let pos = 0; pos < b.size; pos += block) {
			const part = b.slice(pos, pos + block),
				id = hash(new Uint8Array(await part.arrayBuffer()));
			chunks.push(id);
			parts.set(id, part);
		}
		files.push({ name, chunks });
	}
	const missing: string[] = await (
		await post("/missing", [...parts.keys()])
	).json();
	let sent = 0;
	progress(sent, missing.length);
	for (const key of missing) {
		const b = parts.get(key);
		if (!b) throw Error("通信できませんでした");
		await retry(() => backup("/chunks/" + key, "PUT", b));
		progress(++sent, missing.length);
	}
	await post("/commit", { files, title });
}
export async function fetchWork(id: string) {
	const files: Part[] = await (await backup("/" + id)).json();
	const map = new Map<string, Blob>();
	let size = 0;
	for (const file of files) {
		const pieces: Blob[] = [];
		for (const key of file.chunks) {
			if (!/^[a-f0-9]{64}$/.test(key)) throw Error("形式が異なります");
			const b = await (await retry(() => backup("/chunks/" + key))).blob();
			size += b.size;
			if (size > maxSize || hash(new Uint8Array(await b.arrayBuffer())) !== key)
				throw Error("形式が異なります");
			pieces.push(b);
		}
		map.set(file.name, new Blob(pieces));
	}
	return fromFiles(map);
}
