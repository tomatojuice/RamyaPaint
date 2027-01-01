import { initializeApp } from "firebase/app";
import {
	getAuth,
	browserSessionPersistence,
	setPersistence,
	signInWithPopup,
	GoogleAuthProvider,
	createUserWithEmailAndPassword,
	signInWithEmailAndPassword,
	sendEmailVerification,
	sendPasswordResetEmail,
	signOut,
} from "firebase/auth";
declare const FIREBASE: Record<string, string>;
const auth = getAuth(initializeApp(FIREBASE));
const ready = setPersistence(auth, browserSessionPersistence).then(() =>
	auth.authStateReady(),
);
export async function account(
	action: string,
	lang: string,
	email = "",
	password = "",
) {
	await ready;
	auth.languageCode = lang;
	switch (action) {
		case "register":
			await createUserWithEmailAndPassword(auth, email, password);
			break;
		case "login":
			await signInWithEmailAndPassword(auth, email, password);
			break;
		case "google":
			await signInWithPopup(auth, new GoogleAuthProvider());
			break;
		case "reset":
			await sendPasswordResetEmail(auth, email);
			break;
		case "send":
			if (auth.currentUser) await sendEmailVerification(auth.currentUser);
			break;
		case "refresh":
			await auth.currentUser?.reload();
			await auth.currentUser?.getIdToken(true);
			break;
		case "logout":
			await signOut(auth);
			break;
	}
	return {
		email: auth.currentUser?.email || "",
		verified: !!auth.currentUser?.emailVerified,
		google: true,
	};
}
export async function requestBackup(path: string, method: string, body?: Blob) {
	const token = await auth.currentUser?.getIdToken();
	if (!token) throw Error("ログインしてください");
	return fetch("/backup" + path, {
		method,
		body,
		redirect: "error",
		credentials: "omit",
		signal: AbortSignal.timeout(method === "PUT" ? 120000 : 60000),
		headers: {
			Authorization: "Bearer " + token,
			"Content-Type": body?.type || "application/octet-stream",
		},
	});
}
