import { bridge, base64 } from "./store";
export async function account(
	action: string,
	lang: string,
	email = "",
	password = "",
) {
	return JSON.parse(
		await bridge("account", action, JSON.stringify({ lang, email, password })),
	);
}
export async function requestBackup(path: string, method: string, body?: Blob) {
	const reply = JSON.parse(
		await bridge(
			"backup",
			path,
			JSON.stringify({
				method,
				type: body?.type,
				data: body ? await base64(body) : undefined,
			}),
		),
	);
	const bytes = Uint8Array.from(atob(reply.data), (c) => c.charCodeAt(0));
	return new Response(reply.status === 204 ? null : bytes, {
		status: reply.status,
	});
}
