/**
 * MMM-Markets node helper: answers the module's requests for prices from a
 * provider chosen per symbol by its type. Histories are cached for about
 * 24 hours; each provider keeps its own answers as long as its source
 * allows (see `providers/`).
 *
 * The request carries the user's API keys (MagicMirror² has no other way
 * to hand module config to a helper). They are passed to the providers
 * only: never logged, never sent back, and provider instances are kept by
 * a hash of the key, not the key.
 */

const NodeHelper = require("node_helper");
const Log = require("logger");
const { createProviders } = require("./providers/index.js");
const { createHistoryCache } = require("./lib/history-cache.js");
const { fetchItem } = require("./lib/fetch-item.js");

module.exports = NodeHelper.create({
	start () {
		Log.log(`Starting node helper for: ${this.name}`);
		this.registry = new Map();
		this.reported = new Set();
		this.histories = createHistoryCache();
		this.answering = new Set();
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== "MARKETS_REQUEST") return;
		// One request per module instance at a time: a request that comes
		// while the previous answer is still pending is skipped.
		if (this.answering.has(payload.identifier)) return;
		this.answering.add(payload.identifier);
		this.answer(payload).catch((error) => {
			Log.error(`${this.name}: ${error.message}`);
			this.sendSocketNotification("MARKETS_DATA", { identifier: payload.identifier, items: [], networkError: false, configError: error.message });
		}).finally(() => this.answering.delete(payload.identifier));
	},

	/**
	 * The providers for a request. Instances live in a registry shared by
	 * every module instance, so that a provider's caches and request budget
	 * last between updates.
	 * @param {object} payload The request.
	 * @returns {object} The providers.
	 */
	providersFor (payload) {
		const { provider, stockProvider, currencyProvider, tiingoKey, alphaVantageKey, demoState } = payload;
		return createProviders({ provider, stockProvider, currencyProvider, tiingoKey, alphaVantageKey, demoState }, { registry: this.registry });
	},

	/**
	 * Logs a problem once per provider instance and message, not on every
	 * update.
	 * @param {string} id The provider instance's id (holds no key).
	 * @param {string} message The message (holds no key or URL).
	 */
	reportOnce (id, message) {
		const key = `${id}:${message}`;
		if (this.reported.has(key)) return;
		this.reported.add(key);
		Log.error(`${this.name}: ${message}`);
	},

	/**
	 * Fetches every symbol of a request and sends the answer.
	 * @param {{identifier: string, provider?: string, stockProvider?: string, currencyProvider?: string, tiingoKey?: string, alphaVantageKey?: string, demoState?: string, symbols: {symbol: string, type: string}[]}} payload The request.
	 */
	async answer (payload) {
		const providers = this.providersFor(payload);
		const items = await Promise.all(payload.symbols.map(async ({ symbol, type }) => {
			let provider;
			let id;
			try {
				provider = providers.forType(type);
				id = providers.idFor(type);
			} catch (error) {
				Log.error(`${this.name}: ${symbol}: ${error.message}`);
				return { symbol, type, status: "error", message: error.message };
			}
			const historyKey = `${id}:${type}:${String(symbol).toUpperCase()}`;
			const item = await fetchItem({ provider, histories: this.histories, historyKey, symbol, type });
			if (item.status === "error") Log.error(`${this.name}: ${symbol}: ${item.message}`);
			if (item.status === "rejected") this.reportOnce(id, `${item.source} rejected the key. Check the key in the module's config.`);
			if (item.status === "needs-key") this.reportOnce(id, "Stocks need an API key: set tiingoKey or alphaVantageKey (see the README).");
			return item;
		}));
		const networkError = items.some((item) => item.status === "network");
		this.sendSocketNotification("MARKETS_DATA", { identifier: payload.identifier, items, networkError });
	}
});
