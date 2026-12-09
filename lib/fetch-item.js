/**
 * Fetches one symbol for the node helper: the quote on every update, the
 * history through the cache. Kept apart from the helper (which needs
 * MagicMirror²) so that it can be tested with a stub provider.
 */

const { endHistoryAtQuote } = require("./markets-core.js");

const STATUS_BY_CODE = {
	UNKNOWN_SYMBOL: "unknown",
	NETWORK: "network",
	RATE_LIMITED: "limited",
	NEEDS_KEY: "needs-key",
	KEY_REJECTED: "rejected"
};

/**
 * The state the module shows for a provider's error.
 * @param {Error & {code?: string}} error The error.
 * @returns {"unknown"|"network"|"limited"|"needs-key"|"rejected"|"error"} The state.
 */
function statusFor (error) {
	return (error && STATUS_BY_CODE[error.code]) || "error";
}

/**
 * Fetches a symbol's quote and history, each on its own: the item's status
 * follows the quote, and the history is made to end at the quote.
 * @param {{provider: object, histories: object, historyKey: string, symbol: string, type: string}} options What to fetch and from where.
 * @returns {Promise<object>} The item: `{ symbol, type, status, quote?, history?, message? }`.
 */
async function fetchItem ({ provider, histories, historyKey, symbol, type }) {
	const [quote, history] = await Promise.allSettled([
		provider.quote(symbol, type),
		histories.getOrLoad(historyKey, () => provider.history(symbol, type))
	]);
	if (quote.status === "rejected") {
		const status = statusFor(quote.reason);
		const item = { symbol, type, status };
		if (status === "error") item.message = quote.reason && quote.reason.message;
		// The source's name, for "Tiingo rejected the key" and the log.
		if ((status === "rejected" || status === "limited") && quote.reason.source) item.source = quote.reason.source;
		return item;
	}
	// A failed history does not discard a good quote; the module keeps the
	// history it already has.
	const series = history.status === "fulfilled" ? endHistoryAtQuote(history.value, quote.value) : [];
	return { symbol, type, status: "ok", quote: quote.value, history: series };
}

/**
 * What the helper logs, once per provider instance, for an item's state:
 * a rate limit and a missing key are warnings, a rejected key is an error.
 * Other states are not reported this way. The message holds no key or URL.
 * @param {{status: string, source?: string}} item The item.
 * @returns {{level: "warn"|"error", message: string}|null} The report, or null.
 */
function reportFor (item) {
	switch (item.status) {
		case "limited":
			return { level: "warn", message: `${item.source || "The price source"}: rate limit reached. Prices that have not loaded yet wait for the limit to reset; loaded prices stay on screen.` };
		case "needs-key":
			return { level: "warn", message: "Stocks need an API key: set tiingoKey or alphaVantageKey (see the README)." };
		case "rejected":
			return { level: "error", message: `${item.source} rejected the key. Check the key in the module's config.` };
		default:
			return null;
	}
}

module.exports = { fetchItem, statusFor, reportFor };
