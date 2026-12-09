/**
 * MMM-Markets node helper: answers the module's requests for prices from a
 * provider chosen per symbol by its type. Histories are cached for about
 * 24 hours; quotes are asked for on every update.
 */

const NodeHelper = require("node_helper");
const Log = require("logger");
const { createProviders } = require("./providers/index.js");
const { createHistoryCache } = require("./lib/history-cache.js");
const { fetchItem } = require("./lib/fetch-item.js");

module.exports = NodeHelper.create({
	start () {
		Log.log(`Starting node helper for: ${this.name}`);
		this.instances = new Map();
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
	 * The providers for a provider name and demo state, shared by every
	 * module instance that uses them, so that a provider's state (and later
	 * its request budget) lasts between updates.
	 * @param {object} payload The request.
	 * @returns {object} The providers.
	 */
	providersFor (payload) {
		const key = `${payload.provider}:${payload.demoState}`;
		if (!this.instances.has(key)) {
			this.instances.set(key, createProviders({ provider: payload.provider, demoState: payload.demoState }));
		}
		return this.instances.get(key);
	},

	/**
	 * Fetches every symbol of a request and sends the answer.
	 * @param {{identifier: string, provider: string, demoState: string, symbols: {symbol: string, type: string}[]}} payload The request.
	 */
	async answer (payload) {
		const providers = this.providersFor(payload);
		const items = await Promise.all(payload.symbols.map(async ({ symbol, type }) => {
			let provider;
			try {
				provider = providers.forType(type);
			} catch (error) {
				Log.error(`${this.name}: ${symbol}: ${error.message}`);
				return { symbol, type, status: "error", message: error.message };
			}
			const historyKey = `${provider.name}:${payload.demoState}:${type}:${String(symbol).toUpperCase()}`;
			const item = await fetchItem({ provider, histories: this.histories, historyKey, symbol, type });
			if (item.status === "error") Log.error(`${this.name}: ${symbol}: ${item.message}`);
			return item;
		}));
		const networkError = items.some((item) => item.status === "network");
		this.sendSocketNotification("MARKETS_DATA", { identifier: payload.identifier, items, networkError });
	}
});
