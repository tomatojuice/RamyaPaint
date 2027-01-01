import { Platform } from "react-native";
import { initializeApp } from "firebase/app";
import {
	initializeAuth,
	inMemoryPersistence,
	GoogleAuthProvider,
	signInWithCredential,
	createUserWithEmailAndPassword,
	signInWithEmailAndPassword,
	sendEmailVerification,
	sendPasswordResetEmail,
	signOut,
} from "firebase/auth";
import { toByteArray, fromByteArray } from "base64-js";
const apiKey = process.env.EXPO_PUBLIC_PAINT_API_KEY;
const appId = process.env.EXPO_PUBLIC_PAINT_APP_ID;
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const google = !!(webClientId && (Platform.OS === "android" || iosClientId));
const auth =
	apiKey && appId
		? initializeAuth(
				initializeApp({
					apiKey,
					appId,
					projectId: "ramyachat-260313",
					authDomain: "auth.ratolab.uk",
				}),
				{ persistence: inMemoryPersistence },
			)
		: null;
export const configured = !!auth;
let googleSession = false;
function googleSdk() {
	return (
		require("@react-native-google-signin/google-signin") as typeof import("@react-native-google-signin/google-signin")
	).GoogleSignin;
}
export async function handleCloud(action: string, key: string, data: string) {
	if (!auth) throw Error("unconfigured");
	const args = JSON.parse(data);
	await auth.authStateReady();
	if (action === "backup") {
		const { method, type } = args;
		const allowed: Record<string, RegExp> = {
			GET: /^(?:|\/[a-f0-9-]{36}|\/chunks\/[a-f0-9]{64})$/,
			DELETE: /^\/[a-f0-9-]{36}$/,
			POST: /^\/(missing|commit)$/,
			PUT: /^\/chunks\/[a-f0-9]{64}$/,
		};
		if (
			!Object.prototype.hasOwnProperty.call(allowed, method) ||
			!allowed[method].test(key)
		)
			throw Error("invalid");
		const user = auth.currentUser;
		if (!user?.emailVerified) throw Error("unauthorized");
		const token = await user.getIdToken();
		const control = new AbortController();
		const timeout = setTimeout(() => control.abort(), 120000);
		try {
			const res = await fetch("https://ramyapaint.ratolab.uk/backup" + key, {
				method,
				credentials: "omit",
				signal: control.signal,
				headers: {
					Authorization: "Bearer " + token,
					"Content-Type": type || "application/octet-stream",
				},
				body:
					args.data === undefined
						? undefined
						: (toByteArray(args.data).buffer as ArrayBuffer),
			});
			return JSON.stringify({
				status: res.status,
				data:
					res.status === 204
						? ""
						: fromByteArray(new Uint8Array(await res.arrayBuffer())),
			});
		} catch {
			throw Error("network");
		} finally {
			clearTimeout(timeout);
		}
	}
	const { email, password, lang } = args;
	auth.languageCode = lang;
	switch (key) {
		case "google": {
			if (!google) throw Error("unconfigured");
			const sdk = googleSdk();
			sdk.configure({ webClientId, iosClientId });
			if (Platform.OS === "android") await sdk.hasPlayServices();
			const result = await sdk.signIn();
			if (result.type !== "success" || !result.data.idToken)
				throw Error("cancelled");
			await signInWithCredential(
				auth,
				GoogleAuthProvider.credential(result.data.idToken),
			);
			googleSession = true;
			break;
		}
		case "register":
			await createUserWithEmailAndPassword(auth, email, password);
			break;
		case "login":
			await signInWithEmailAndPassword(auth, email, password);
			break;
		case "send":
			if (auth.currentUser) await sendEmailVerification(auth.currentUser);
			break;
		case "reset":
			await sendPasswordResetEmail(auth, email);
			break;
		case "refresh":
			await auth.currentUser?.reload();
			await auth.currentUser?.getIdToken(true);
			break;
		case "logout":
			await signOut(auth);
			if (googleSession)
				await googleSdk()
					.signOut()
					.catch(() => {});
			googleSession = false;
			break;
	}
	return JSON.stringify({
		email: auth.currentUser?.email || "",
		verified: !!auth.currentUser?.emailVerified,
		google,
	});
}
