module.exports = ({ config }) => {
	const client = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
	if (client) {
		if (!/^[-\w]+\.apps\.googleusercontent\.com$/.test(client))
			throw Error("Check iOS OAuth client ID");
		config.plugins = [
			...(config.plugins || []),
			[
				"@react-native-google-signin/google-signin",
				{ iosUrlScheme: client.split(".").reverse().join(".") },
			],
		];
	}
	// RamyaPaint AdMob
 const androidAppId = process.env.ADMOB_ANDROID_APP_ID;
 if (!/^ca-app-pub-[0-9]{16}~[0-9]{10}$/.test(androidAppId || "")) throw Error("Check ADMOB_ANDROID_APP_ID");
 config.plugins = [...(config.plugins || []), ["react-native-google-mobile-ads", { androidAppId, delayAppMeasurementInit:true }]];
 return config;
};
