import * as picker from "expo-image-picker";
import * as documents from "expo-document-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";

export async function pickPhoto(source: string) {
	let uri: string;
	let mime: string | undefined;
	if (source === "files") {
		const result = await documents.getDocumentAsync({
			type: "image/*",
			multiple: false,
			copyToCacheDirectory: true,
		});
		if (result.canceled) return null;
		({ uri, mimeType: mime } = result.assets[0]);
	} else {
		if (source !== "cam" && source !== "album") throw Error("ファイルエラー");
		if (source === "cam") {
			const permission = await picker.requestCameraPermissionsAsync();
			if (!permission.granted) throw Error("cameraDenied");
		}
		const launch =
			source === "cam"
				? picker.launchCameraAsync
				: picker.launchImageLibraryAsync;
		const result = await launch({
			mediaTypes: ["images"],
			quality: 1,
			allowsEditing: false,
		});
		if (result.canceled) return null;
		({ uri, mimeType: mime } = result.assets[0]);
	}
	// Decode HEIC and honor orientation before transferring bounded chunks to WebView.
	const context = ImageManipulator.manipulate(uri);
	try {
		let image = await context.renderAsync();
		try {
			if (Math.max(image.width, image.height) > 2400) {
				context.resize(
					image.width >= image.height ? { width: 2400 } : { height: 2400 },
				);
				const scaled = await context.renderAsync();
				image.release();
				image = scaled;
			}
			const alpha =
				/image\/(png|webp|gif)/i.test(mime || "") ||
				/\.(png|webp|gif)$/i.test(uri);
			const saved = await image.saveAsync({
				format: alpha ? SaveFormat.PNG : SaveFormat.JPEG,
				compress: 0.96,
			});
			return {
				file: new File(saved.uri),
				type: alpha ? "image/png" : "image/jpeg",
			};
		} finally {
			image.release();
		}
	} finally {
		context.release();
	}
}
