/**
 * Price providers.
 *
 * A provider is an object with:
 * - `name`: its config name;
 * - `quote(symbol, type)`: resolves to the latest quote,
 *   `{ symbol, type, name?, price, previousClose, change, changePercent,
 *      time, marketOpen, nextOpen?, endOfDay?, source }` (times in epoch
 *   milliseconds; `endOfDay` marks a closing price, `source` names where
 *   it came from for the footer's credit: "tiingo", "alphavantage", "ecb"
 *   or "demo");
 * - `history(symbol, type)`: resolves to the daily series, oldest first,
 *   `[{ t, v }]`. The helper caches it for about 24 hours.
 * Both reject with an error from `errors.js` when the symbol is unknown
 * (`code: "UNKNOWN_SYMBOL"`), the source cannot be reached
 * (`code: "NETWORK"`), it refuses for too many requests
 * (`code: "RATE_LIMITED"`), no key is configured (`code: "NEEDS_KEY"`) or
 * the key is refused (`code: "KEY_REJECTED"`).
 *
 * A provider is chosen per symbol by its `type`:
 * - currencies: `currencyProvider`, "frankfurter" (default) or "demo";
 * - stocks: `stockProvider`, "tiingo", "alphavantage" or "demo"; by default
 *   Tiingo when `tiingoKey` is set, else Alpha Vantage when
 *   `alphaVantageKey` is set, else none (each stock says it needs a key).
 * `provider: "demo"` forces the demo for everything.
 *
 * Provider instances are kept in a registry by provider name and a hash of
 * the key (never the key itself), so that their caches and request budgets
 * last between updates and are shared by every module instance with the
 * same key.
 */

const { createHash } = require("node:crypto");
const { createDemoProvider } = require("./demo.js");
const { createFrankfurterProvider } = require("./frankfurter.js");
const { createTiingoProvider, tiingoBudget } = require("./tiingo.js");
const { createAlphaVantageProvider, alphaVantageBudget } = require("./alphavantage.js");
const { sharedBudget } = require("./budget.js");
const { MissingKeyError } = require("./errors.js");

const TYPES = ["stock", "currency"];
const CHOICES = {
	stock: ["tiingo", "alphavantage", "demo"],
	currency: ["frankfurter", "demo"]
};
const KEY_OPTION = { tiingo: "tiingoKey", alphavantage: "alphaVantageKey" };

/**
 * A configured key, or "" when there is none.
 * @param {object} config The module's config.
 * @param {string} option The option's name.
 * @returns {string} The key.
 */
function keyOf (config, option) {
	const value = config[option];
	return typeof value === "string" ? value.trim() : "";
}

/**
 * A short hash of a key, to tell keys apart without keeping them as names.
 * @param {string} key The key.
 * @returns {string} 16 hex digits.
 */
function hashKey (key) {
	return createHash("sha256").update(key).digest("hex").slice(0, 16);
}

/**
 * The provider name per symbol type for a config.
 * @param {object} config The module's config.
 * @returns {{stock: string, currency: string}} Provider names; "none" for stocks without a key.
 */
function chooseProviders (config) {
	if (config.provider === "demo") return { stock: "demo", currency: "demo" };
	if (config.provider) {
		throw new Error(`Unknown provider "${config.provider}". Use provider: "demo", or stockProvider and currencyProvider.`);
	}
	const currency = config.currencyProvider || "frankfurter";
	if (!CHOICES.currency.includes(currency)) {
		throw new Error(`Unknown currencyProvider "${currency}". Use "frankfurter" or "demo".`);
	}
	let stock = config.stockProvider;
	if (stock && !CHOICES.stock.includes(stock)) {
		throw new Error(`Unknown stockProvider "${stock}". Use "tiingo", "alphavantage" or "demo".`);
	}
	if (!stock) {
		if (keyOf(config, "tiingoKey")) stock = "tiingo";
		else if (keyOf(config, "alphaVantageKey")) stock = "alphavantage";
		else stock = "none";
	}
	if (KEY_OPTION[stock] && !keyOf(config, KEY_OPTION[stock])) stock = "none";
	return { stock, currency };
}

/**
 * The registry id of a provider: its name, the demo state, or a hash of its key.
 * @param {string} name The provider's name.
 * @param {object} config The module's config.
 * @returns {string} The id.
 */
function providerId (name, config) {
	if (name === "demo") return `demo:${config.demoState || "live"}`;
	if (KEY_OPTION[name]) return `${name}:${hashKey(keyOf(config, KEY_OPTION[name]))}`;
	return name;
}

/** The provider for stocks without a key: every symbol needs one. */
const NO_KEY = {
	name: "none",
	quote: async (symbol, type) => { throw new MissingKeyError(type); },
	history: async (symbol, type) => { throw new MissingKeyError(type); }
};

/**
 * Makes a provider.
 * @param {string} name The provider's name.
 * @param {object} config The module's config.
 * @param {{fetch?: Function, now?: () => number}} options The fetch and the clock.
 * @returns {object} The provider.
 */
function makeProvider (name, config, { fetch, now }) {
	const id = providerId(name, config);
	switch (name) {
		case "demo":
			return createDemoProvider({ state: config.demoState, now });
		case "frankfurter":
			return createFrankfurterProvider({ fetch, now });
		case "tiingo":
			return createTiingoProvider({ key: keyOf(config, "tiingoKey"), fetch, now, budget: sharedBudget(id, () => tiingoBudget(now)) });
		case "alphavantage":
			return createAlphaVantageProvider({ key: keyOf(config, "alphaVantageKey"), fetch, now, budget: sharedBudget(id, () => alphaVantageBudget(now)) });
		default:
			return NO_KEY;
	}
}

/**
 * Creates the providers for a module instance's config.
 * @param {object} config The module's config: provider, stockProvider, currencyProvider, tiingoKey, alphaVantageKey, demoState.
 * @param {{fetch?: Function, now?: () => number, registry?: Map<string, object>}} [options] The fetch and the clock (for tests), and the registry that keeps provider instances between calls.
 * @returns {{names: {stock: string, currency: string}, forType: (type: string) => object, idFor: (type: string) => string}} The providers by symbol type.
 */
function createProviders (config, { fetch = globalThis.fetch, now = Date.now, registry = new Map() } = {}) {
	const names = chooseProviders(config);
	const idFor = (type) => {
		if (!TYPES.includes(type)) throw new Error(`Unknown symbol type "${type}". Use "stock" or "currency".`);
		return providerId(names[type], config);
	};
	return {
		names,
		idFor,
		forType (type) {
			const id = idFor(type);
			if (!registry.has(id)) registry.set(id, makeProvider(names[type], config, { fetch, now }));
			return registry.get(id);
		}
	};
}

module.exports = { createProviders, chooseProviders, providerId, hashKey, TYPES };
