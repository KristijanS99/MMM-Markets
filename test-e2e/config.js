/*
 * The MagicMirror² config of the browser test (test-e2e/). Only this
 * module, with the demo provider: no network, no key. setup-magicmirror.sh
 * copies it into MagicMirror²'s config folder.
 */
const config = {
	address: "localhost",
	port: 8080,
	basePath: "/",
	ipWhitelist: ["127.0.0.1", "::ffff:127.0.0.1", "::1"],
	language: "en",
	locale: "en-GB",
	logLevel: ["INFO", "LOG", "WARN", "ERROR"],
	timeFormat: 24,
	units: "metric",

	modules: [
		{
			module: "MMM-Markets",
			position: "top_left",
			config: { provider: "demo", layout: "rows" }
		},
		{
			module: "MMM-Markets",
			position: "top_right",
			config: {
				provider: "demo",
				layout: "tiles",
				symbols: [
					{ symbol: "AAPL", type: "stock" },
					{ symbol: "NVDA", type: "stock" },
					{ symbol: "MSFT", type: "stock" },
					{ symbol: "SAP", type: "stock" },
					{ symbol: "EUR/USD", type: "currency" },
					{ symbol: "EUR/CZK", type: "currency" }
				]
			}
		},
		{
			module: "MMM-Markets",
			position: "bottom_left",
			// No rotation while the test runs.
			config: { provider: "demo", layout: "featured", rotateInterval: 60 * 60 * 1000 }
		}
	]
};

/*************** DO NOT EDIT THE LINE BELOW ***************/
if (typeof module !== "undefined") {
	module.exports = config;
}
