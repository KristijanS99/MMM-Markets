/**
 * MMM-Markets node helper: answers the module's requests for prices from a
 * provider chosen per symbol by its type. Histories are cached for about
 * 24 hours; quotes are asked for on every update.
 */

const NodeHelper = require("node_helper");
const Log = require("logger");
const { createProviders } = require("./providers/index.js");
const { createHistoryCache } = require("./lib/history-cache.js");

module.exports = NodeHelper.create({
	start () {
		Log.log(`Starting node helper for: ${this.name}`);
		this.instances = new Map();
		this.histories = createHistoryCache();
	},

	socketNotificationReceived (notification, payload) {
		if (notification === "MARKETS_REQUEST") {
			this.answer(payload).catch((error) => {
				Log.error(`${this.name}: ${error.message}`);
				this.sendSocketNotification("MARKETS_DATA", { identifier: payload.identifier, items: [], networkError: false, configError: error.message });
			});
		}
	},

	/**
	 * The providers of one module instance, kept so that a provider's state
	 * lasts between updates.
	 * @param {object} payload The request.
	 * @returns {object} The providers.
	 */
	providersFor (payload) {
		const key = `${payload.identifier}:${payload.provider}:${payload.demoState}`;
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
			try {
				const provider = providers.forType(type);
				const [quote, history] = await Promise.all([
					provider.quote(symbol, type),
					this.histories.getOrLoad(`${provider.name}:${payload.demoState}:${type}:${String(symbol).toUpperCase()}`, () => provider.history(symbol, type))
				]);
				return { symbol, type, status: "ok", quote, history };
			} catch (error) {
				if (error.code === "UNKNOWN_SYMBOL") return { symbol, type, status: "unknown" };
				if (error.code === "NETWORK") return { symbol, type, status: "network" };
				Log.error(`${this.name}: ${symbol}: ${error.message}`);
				return { symbol, type, status: "error", message: error.message };
			}
		}));
		const networkError = items.some((item) => item.status === "network");
		this.sendSocketNotification("MARKETS_DATA", { identifier: payload.identifier, items, networkError });
	}
});
