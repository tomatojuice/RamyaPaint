import GalleryAds from "./GalleryAds";
import {
	Alert,
	Linking,
	View,
	Image,
	StyleSheet,
	useWindowDimensions,
} from "react-native";
import { configured, handleCloud } from "./auth";
import React, { useRef } from "react";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as fs from "expo-file-system/legacy";
import { handle } from "./storage";
import html from "./html";
import { useLocales } from "expo-localization";
const settingsFile = fs.documentDirectory + "language.txt";
export default function App() {
	const ref = useRef<WebView>(null),
		queue = useRef(Promise.resolve());
	const { width, height } = useWindowDimensions();
	const [loading, setLoading] = React.useState(true);
	const [galleryState,setGalleryState] = React.useState(0);
	const [language,setLanguage] = React.useState("auto");
	const splashSize = Math.min(560, Math.min(width, height) * 0.8);
	React.useEffect(() => {
		if (!loading) return;
		const timer = setTimeout(() => setLoading(false), 8000);
		return () => clearTimeout(timer);
	}, [loading]);
	const system = useLocales()[0]?.languageTag || "en";
	const latest = useRef(system);
	latest.current = system;
	const [source, setSource] = React.useState<{ html: string } | null>(null);
	React.useEffect(() => {
		let live = true;
		fs.readAsStringAsync(settingsFile)
			.catch(() => "auto")
			.then((choice) => {
				if (!live) return;
				setLanguage(choice);
				const prefs = JSON.stringify({
					language: latest.current,
					choice,
				}).replaceAll("<", "\\u003c");
				setSource({
					html: html.replace(
						"<head>",
						() =>
							"<head><script>window.paintAccount=" +
							configured +
							";window.paintLocale=" +
							prefs +
							"</script>",
					),
				});
			});
		return () => {
			live = false;
		};
	}, []);
	function syncSystem() {
		ref.current?.injectJavaScript(
			"if(window.paintLocale){window.paintLocale.language=" +
				JSON.stringify(latest.current) +
				';window.dispatchEvent(new Event("languagechange"))}true;',
		);
	}
	React.useEffect(syncSystem, [system]);

	function receive(e: WebViewMessageEvent) {
		const task = JSON.parse(e.nativeEvent.data);
		if (task.action === "galleryVisibility") {
			setGalleryState(task.state === 2 ? 2 : task.state === 1 ? 1 : 0);
			return;
		}
		if (task.action === "editorReady") {
			setLoading(false);
			return;
		}
		if (task.action === "support") {
			if (
				typeof task.key !== "string" ||
				![
					"TERMS.html",
					"PRIVACY_POLICY.html",
					"delete-account.html",
					"TERMS_en.html",
					"PRIVACY_POLICY_en.html",
					"delete-account_en.html",
				].includes(task.key)
			)
				return;
			const url = "https://tomatojuice.github.io/RamyaPaint/" + task.key;
			void Linking.openURL(url).catch(() =>
				Alert.alert("RamyaPaint", url + "\nratolab@proton.me"),
			);
			return;
		}
		const reply = (value: string | null, error?: string) =>
			ref.current?.injectJavaScript(
				"window.reply(..." +
					JSON.stringify([task.id, value, error]) +
					");true;",
			);
		if (task.action === "account" || task.action === "backup") {
			void handleCloud(task.action, task.key, task.data).then(
				(v) => reply(v),
				(e) => reply(null, e?.code || e?.message || "network"),
			);
			return;
		}
		queue.current = queue.current.then(async () => {
			try {
				if (task.action === "language") {
					await fs.writeAsStringAsync(settingsFile, task.key);
					setLanguage(task.key);
					return;
				}
				reply(await handle(task));
			} catch (err) {
				reply(null, err instanceof Error ? err.message : String(err));
			}
		});
	}
	return (
		<SafeAreaProvider>
			<SafeAreaView
				style={{ flex: 1, backgroundColor: loading ? "#FFF5F8" : "#fff" }}
			>
				{source && (
					<WebView
						ref={ref}
						source={source}
						onLoadStart={()=>setGalleryState(0)}
						onLoadEnd={syncSystem}
						onMessage={receive}
						originWhitelist={["*"]}
						onShouldStartLoadWithRequest={(e) => e.url === "about:blank"}
						scrollEnabled={false}
						bounces={false}
						javaScriptCanOpenWindowsAutomatically={false}
						allowFileAccess={false}
					/>
				)}
				<GalleryAds state={loading ? 0 : galleryState} language={language} />
				{loading && (
					<View
						style={[
							StyleSheet.absoluteFillObject,
							{
								backgroundColor: "#FFF5F8",
								alignItems: "center",
								justifyContent: "center",
							},
						]}
					>
						<Image
							source={require("./assets/splash-icon.png")}
							resizeMode="contain"
							style={{ width: splashSize, height: splashSize }}
						/>
					</View>
				)}
			</SafeAreaView>
		</SafeAreaProvider>
	);
}
