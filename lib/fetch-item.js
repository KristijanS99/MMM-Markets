/**
 * Fetches one symbol for the node helper: the quote on every update, the
 * history through the cache. Kept apart from the helper (which needs
 * MagicMirror²) so that it can be tested with a stub provider.
 */

const STATUS_BY_CODE = {
	UNKNOWN_SYMBOL: "unknown",
	NETWORK: "network",
	RATE_LIMITED: "limited"
};

/**
 * The state the module shows for a provider's error.
 * @param {Error & {code?: string}} error The error.
 * @returns {"unknown"|"network"|"limited"|"error"} The state.
 */
function statusFor (error) {
	return (error && STATUS_BY_CODE[error.code]) || "error";
}

/**
 * Fetches a symbol's quote and history.
 * @param {{provider: object, histories: object, historyKey: string, symbol: string, type: string}} options What to fetch and from where.
 * @returns {Promise<object>} The item: `{ symbol, type, status, quote?, history?, message? }`.
 */
async function fetchItem ({ provider, histories, historyKey, symbol, type }) {
	try {
		const [quote, history] = await Promise.all([
			provider.quote(symbol, type),
			histories.getOrLoad(historyKey, () => provider.history(symbol, type))
		]);
		return { symbol, type, status: "ok", quote, history };
	} catch (error) {
		const status = statusFor(error);
		const item = { symbol, type, status };
		if (status === "error") item.message = error.message;
		return item;
	}
}

module.exports = { fetchItem, statusFor };
