/**
 * A small time-based cache for price histories. Daily histories change once
 * a day, so the helper keeps them for about 24 hours instead of asking the
 * provider on every update.
 */

const DAY = 24 * 60 * 60 * 1000;

/**
 * Creates a cache.
 * @param {{ttlMs?: number, now?: () => number}} [options] Lifetime of an entry and the clock.
 * @returns {{get: (key: string) => any, set: (key: string, value: any) => void, getOrLoad: (key: string, load: () => Promise<any>) => Promise<any>}} The cache.
 */
function createHistoryCache ({ ttlMs = DAY, now = Date.now } = {}) {
	const entries = new Map();

	const get = (key) => {
		const entry = entries.get(key);
		if (!entry) return undefined;
		if (now() - entry.at >= ttlMs) {
			entries.delete(key);
			return undefined;
		}
		return entry.value;
	};

	const set = (key, value) => {
		entries.set(key, { value, at: now() });
	};

	const getOrLoad = async (key, load) => {
		const cached = get(key);
		if (cached !== undefined) return cached;
		const value = await load();
		set(key, value);
		return value;
	};

	return { get, set, getOrLoad };
}

module.exports = { createHistoryCache, DAY };
