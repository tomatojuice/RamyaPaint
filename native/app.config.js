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
	return config;
};
