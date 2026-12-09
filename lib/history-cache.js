/**
 * A small time-based cache for price histories. Daily histories change once
 * a day, so the helper keeps them for about 24 hours instead of asking the
 * provider on every update. When a reload fails, the expired history is
 * given instead of none.
 */

const DAY = 24 * 60 * 60 * 1000;

/**
 * Creates a cache.
 * @param {{ttlMs?: number, now?: () => number}} [options] Lifetime of an entry and the clock.
 * @returns {{get: (key: string) => any, set: (key: string, value: any) => void, getOrLoad: (key: string, load: () => Promise<any>) => Promise<any>}} The cache.
 */
function createHistoryCache ({ ttlMs = DAY, now = Date.now } = {}) {
	const entries = new Map();
	const pending = new Map();

	const fresh = (entry) => now() - entry.at < ttlMs;

	// An expired entry is kept: it is given when a reload fails.
	const get = (key) => {
		const entry = entries.get(key);
		return entry && fresh(entry) ? entry.value : undefined;
	};

	const set = (key, value) => {
		entries.set(key, { value, at: now() });
	};

	// Calls for a key that is already loading share that load.
	const getOrLoad = (key, load) => {
		const entry = entries.get(key);
		if (entry && fresh(entry)) return Promise.resolve(entry.value);
		if (pending.has(key)) return pending.get(key);
		const loading = (async () => {
			try {
				const value = await load();
				set(key, value);
				return value;
			} catch (error) {
				if (entry) return entry.value;
				throw error;
			} finally {
				pending.delete(key);
			}
		})();
		pending.set(key, loading);
		return loading;
	};

	return { get, set, getOrLoad };
}

module.exports = { createHistoryCache, DAY };
