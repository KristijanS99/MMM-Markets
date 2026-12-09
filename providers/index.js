/**
 * Price providers.
 *
 * A provider is an object with:
 * - `name`: its config name;
 * - `quote(symbol, type)`: resolves to the latest quote,
 *   `{ symbol, type, name?, price, previousClose, change, changePercent,
 *      time, marketOpen, nextOpen? }` (times in epoch milliseconds);
 * - `history(symbol, type)`: resolves to the daily series, oldest first,
 *   `[{ t, v }]`, ending at the quoted price. The helper caches it for
 *   about 24 hours.
 * Both reject with an error from `errors.js` when the symbol is unknown
 * (`code: "UNKNOWN_SYMBOL"`), the source cannot be reached
 * (`code: "NETWORK"`) or it refuses for too many requests
 * (`code: "RATE_LIMITED"`).
 *
 * A provider is chosen per symbol by its `type` ("stock" or "currency").
 * Version 1 will add Frankfurter for currencies and Tiingo or Alpha Vantage
 * for stocks; today only the demo provider exists.
 */

const { createDemoProvider } = require("./demo.js");

const TYPES = ["stock", "currency"];

/**
 * Creates the providers for a module instance.
 * @param {{provider?: string, demoState?: string}} config The module's config.
 * @param {{now?: () => number}} [options] The clock (for tests).
 * @returns {{forType: (type: string) => object}} The providers by symbol type.
 */
function createProviders (config, options = {}) {
	const name = config.provider || "demo";
	if (name !== "demo") {
		throw new Error(`Unknown provider "${name}". The only provider today is "demo".`);
	}
	const demo = createDemoProvider({ state: config.demoState, now: options.now });
	const byType = { stock: demo, currency: demo };
	return {
		forType (type) {
			if (!TYPES.includes(type)) throw new Error(`Unknown symbol type "${type}". Use "stock" or "currency".`);
			return byType[type];
		}
	};
}

module.exports = { createProviders, TYPES };
