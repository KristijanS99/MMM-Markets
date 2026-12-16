/**
 * Request budgets: how many requests a source allows per hour or per day.
 * A budget is shared by everything that uses the same key, so that two
 * module instances with one key do not spend it twice. Budgets live in
 * memory: a restart of MagicMirror² starts them afresh.
 */

const { RateLimitedError } = require("./errors.js");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Windows by name: the number of the window a moment falls in. */
const WINDOWS = {
	hour: (t) => Math.floor(t / HOUR),
	// Days start at midnight UTC.
	day: (t) => Math.floor(t / DAY)
};

/**
 * Creates a budget.
 * @param {{source: string, limits: {per: "hour"|"day", limit: number}[], now?: () => number}} options The source's name, its limits and the clock.
 * @returns {{take: (options?: {keep?: object}) => void, exhaust: (per?: string) => void, remaining: (per: string) => number}} The budget.
 */
function createBudget ({ source, limits, now = Date.now }) {
	const counters = limits.map(({ per, limit }) => ({ per, limit, window: null, used: 0 }));

	const current = (counter) => {
		const window = WINDOWS[counter.per](now());
		if (counter.window !== window) {
			counter.window = window;
			counter.used = 0;
		}
		return counter;
	};

	return {
		/**
		 * Spends one request, or throws a RateLimitedError when a limit is
		 * reached. `keep` leaves units of a window for other requests: with
		 * `{ hour: 6 }` the request is refused once only 6 of the hour are left.
		 * @param {{keep?: {hour?: number, day?: number}}} [options] Units to leave per window.
		 */
		take ({ keep = {} } = {}) {
			const full = counters.map(current).find((c) => c.used >= c.limit);
			if (full) throw new RateLimitedError(`${source}: the ${full.limit} requests a ${full.per} are used up.`, source);
			const kept = counters.find((c) => c.used >= c.limit - (keep[c.per] || 0));
			if (kept) throw new RateLimitedError(`${source}: the last ${keep[kept.per]} requests of the ${kept.per} are kept for other requests.`, source);
			for (const c of counters) c.used += 1;
		},
		/**
		 * Marks a window as used up (every window when none is named), when the
		 * source says so itself.
		 * @param {"hour"|"day"} [per] The window.
		 */
		exhaust (per) {
			for (const c of counters.filter((x) => !per || x.per === per).map(current)) c.used = c.limit;
		},
		remaining (per) {
			const c = counters.find((x) => x.per === per);
			return c ? c.limit - current(c).used : Infinity;
		}
	};
}

const shared = new Map();

/**
 * The budget shared by everything that uses an id (a source and a hash of
 * its key), made on first use.
 * @param {string} id The id.
 * @param {() => object} make Makes the budget.
 * @returns {object} The budget.
 */
function sharedBudget (id, make) {
	if (!shared.has(id)) shared.set(id, make());
	return shared.get(id);
}

module.exports = { createBudget, sharedBudget, HOUR, DAY };
