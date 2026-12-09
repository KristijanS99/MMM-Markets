/**
 * A small cache for a provider's answers, with an expiry chosen per answer.
 * Calls for a key that is already loading share that load, so one update
 * that asks for a symbol's quote and history makes one request where the
 * source gives both at once.
 */

/**
 * Creates a memo.
 * @param {{now?: () => number}} [options] The clock.
 * @returns {{get: Function, clear: () => void}} The memo.
 */
function createMemo ({ now = Date.now } = {}) {
	const entries = new Map();
	const pending = new Map();

	/**
	 * The cached answer for a key, or a new one.
	 * @param {string} key The key.
	 * @param {() => Promise<any>} load Loads the answer.
	 * @param {{until: (value: any) => number, errorUntil?: (error: Error) => number}} expiry When an answer expires, and when an error does (errors are not kept unless `errorUntil` gives a later time than now).
	 * @returns {Promise<any>} The answer.
	 */
	const get = (key, load, { until, errorUntil = () => 0 }) => {
		const entry = entries.get(key);
		if (entry && now() < entry.expires) {
			return entry.error ? Promise.reject(entry.error) : Promise.resolve(entry.value);
		}
		if (pending.has(key)) return pending.get(key);
		const loading = (async () => {
			try {
				const value = await load();
				entries.set(key, { value, expires: until(value) });
				return value;
			} catch (error) {
				const expires = errorUntil(error);
				if (expires > now()) entries.set(key, { error, expires });
				else entries.delete(key);
				throw error;
			} finally {
				pending.delete(key);
			}
		})();
		pending.set(key, loading);
		return loading;
	};

	return { get, clear: () => entries.clear() };
}

module.exports = { createMemo };
