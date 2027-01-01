const { withAndroidManifest } = require("expo/config-plugins");
// A drawing tablet can import images even if it has no rear camera.
module.exports = (config) =>
	withAndroidManifest(config, (mod) => {
		const manifest = mod.modResults.manifest;
		const features = (manifest["uses-feature"] ||= []);
		for (const name of [
			"android.hardware.camera",
			"android.hardware.camera.autofocus",
		]) {
			let item = features.find((x) => x.$["android:name"] === name);
			if (!item) {
				item = { $: { "android:name": name } };
				features.push(item);
			}
			item.$["android:required"] = "false";
		}
		return mod;
	});
