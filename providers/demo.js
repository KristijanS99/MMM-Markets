/**
 * The demo provider: made-up but believable prices, with no network.
 *
 * Every number is derived from the symbol, so the same symbol always shows
 * the same price, change and line. The line always agrees with the change:
 * it ends at the quoted price, its last day moves the way the change says,
 * and over the whole period it moves the same way.
 *
 * `state` makes the module's states reachable for screenshots and tests:
 * - "live" (default): markets open, fresh prices;
 * - "loading": no answer ever comes (the loading skeleton stays);
 * - "closed": stock markets closed, last close and next open;
 * - "stale": stock prices two hours old while the market is open;
 * - "offline": every call fails as a network error;
 * - "connection-lost": the first answer per symbol comes, later ones fail.
 * The symbol "UNKNOWN", and any symbol that is not shaped like a ticker
 * ("AAPL", "BRK.B") or a currency pair ("EUR/USD"), is unknown.
 */

const { UnknownSymbolError, NetworkError } = require("./errors.js");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const POINTS = 31;

/** Symbols with fixed numbers, those of the approved design. */
const DEMO_SYMBOLS = [
	{ symbol: "AAPL", type: "stock", name: "Apple", price: 212.44, changePercent: 1.8 },
	{ symbol: "NVDA", type: "stock", name: "NVIDIA", price: 138.07, changePercent: -2.3 },
	{ symbol: "MSFT", type: "stock", name: "Microsoft", price: 447.9, changePercent: 0.4 },
	{ symbol: "SAP", type: "stock", name: "SAP", price: 214.6, changePercent: 0 },
	{ symbol: "EUR/CZK", type: "currency", name: "Euro in koruna", price: 25.31, changePercent: -0.1 },
	{ symbol: "EUR/USD", type: "currency", name: "Euro in US dollars", price: 1.0842, changePercent: 0.2 }
];

const SHAPES = {
	stock: /^[A-Z0-9][A-Z0-9.-]{0,9}$/,
	currency: /^[A-Z]{3}\/[A-Z]{3}$/
};

/**
 * FNV-1a hash of a string.
 * @param {string} text The text.
 * @returns {number} A 32-bit unsigned hash.
 */
function hash (text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h;
}

/**
 * A small seeded random generator (mulberry32).
 * @param {number} seed The seed.
 * @returns {() => number} Numbers in [0, 1).
 */
function random (seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Rounds a value to a number of decimals.
 * @param {number} value The value.
 * @param {number} decimals Decimals.
 * @returns {number} The rounded value.
 */
function round (value, decimals) {
	const f = 10 ** decimals;
	return Math.round(value * f) / f;
}

/**
 * The fixed shape of a symbol: price, change, period change and line.
 * @param {string} symbol The symbol, upper case.
 * @param {string} type "stock" or "currency".
 * @returns {{name?: string, price: number, previousClose: number, changePercent: number, values: number[]}} The numbers.
 */
function shape (symbol, type) {
	const rand = random(hash(`${type}:${symbol}`));
	const known = DEMO_SYMBOLS.find((s) => s.symbol === symbol && s.type === type);
	const decimalsFor = (p) => (type === "currency" && p < 10 ? 4 : 2);

	let price;
	let changePercent;
	if (known) {
		({ price, changePercent } = known);
	} else {
		price = type === "currency" ? 0.5 + rand() * 30 : 10 + rand() * 490;
		price = round(price, decimalsFor(price));
		changePercent = round((rand() * 2 - 1) * 3, 1);
		if (Math.abs(changePercent) < 0.3) changePercent = 0;
	}
	const decimals = decimalsFor(price);
	const sign = Math.sign(changePercent);
	// Over the whole period the line moves the same way as the last day.
	const periodPercent = sign * (Math.abs(changePercent) + 1 + rand() * 5);

	const previousClose = sign === 0 ? price : round(price / (1 + changePercent / 100), decimals);
	const first = sign === 0 ? price : previousClose / (1 + periodPercent / 100);

	// A random walk pinned to `first` and `previousClose` (a Brownian bridge).
	const m = POINTS - 2;
	const walk = [0];
	for (let k = 1; k <= m; k++) walk.push(walk[k - 1] + (rand() - 0.5));
	const amplitude = (type === "currency" ? 0.004 : 0.015) * price;
	const values = [];
	for (let k = 0; k <= m; k++) {
		const trend = first + (previousClose - first) * (k / m);
		const bridge = walk[k] - walk[m] * (k / m);
		values.push(round(Math.max(trend + bridge * amplitude, price * 0.2), 4));
	}
	values[0] = round(first, 4);
	values[m] = previousClose;
	values.push(price);

	return { name: known && known.name, price, previousClose, changePercent, values };
}

/**
 * The most recent weekday at the given UTC time, at or before `now`.
 * @param {number} now Epoch milliseconds.
 * @param {number} hour UTC hour.
 * @param {number} minute UTC minute.
 * @returns {number} Epoch milliseconds.
 */
function lastWeekdayAt (now, hour, minute) {
	const d = new Date(now);
	let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, minute);
	if (t > now) t -= DAY;
	while ([0, 6].includes(new Date(t).getUTCDay())) t -= DAY;
	return t;
}

/**
 * The next weekday at the given UTC time, after `now`.
 * @param {number} now Epoch milliseconds.
 * @param {number} hour UTC hour.
 * @param {number} minute UTC minute.
 * @returns {number} Epoch milliseconds.
 */
function nextWeekdayAt (now, hour, minute) {
	const d = new Date(now);
	let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, minute);
	if (t <= now) t += DAY;
	while ([0, 6].includes(new Date(t).getUTCDay())) t += DAY;
	return t;
}

/**
 * Creates the demo provider.
 * @param {{state?: string, now?: () => number}} [options] The demo state and the clock.
 * @returns {{name: string, quote: Function, history: Function}} The provider.
 */
function createDemoProvider ({ state = "live", now = Date.now } = {}) {
	const answered = new Set();

	/**
	 * Checks the symbol and the demo state before answering.
	 * @param {string} symbol The symbol.
	 * @param {string} type The type.
	 * @param {boolean} counts Whether this call uses up the one answer of "connection-lost".
	 * @returns {Promise<string>} The normalised symbol.
	 */
	const gate = async (symbol, type, counts) => {
		if (state === "loading") await new Promise(() => {});
		if (state === "offline") throw new NetworkError("Demo: the price source cannot be reached.");
		const s = String(symbol || "").trim().toUpperCase();
		if (state === "connection-lost" && counts) {
			if (answered.has(`${type}:${s}`)) throw new NetworkError("Demo: the connection was lost.");
			answered.add(`${type}:${s}`);
		}
		if (s === "UNKNOWN" || !SHAPES[type] || !SHAPES[type].test(s)) throw new UnknownSymbolError(symbol);
		return s;
	};

	/**
	 * The time of the latest price, and whether the market is open.
	 * @param {string} type The type.
	 * @returns {{time: number, marketOpen: boolean, nextOpen?: number}} Market facts.
	 */
	const market = (type) => {
		const t = now();
		if (type === "currency") return { time: t, marketOpen: true };
		if (state === "closed") {
			// The US close and the next US open in winter time (21:00 and 14:30 UTC,
			// 22:00 and 15:30 in Central Europe); summer times are an hour earlier.
			return { time: lastWeekdayAt(t, 21, 0), marketOpen: false, nextOpen: nextWeekdayAt(t, 14, 30) };
		}
		if (state === "stale") return { time: t - 2 * HOUR, marketOpen: true };
		return { time: t, marketOpen: true };
	};

	return {
		name: "demo",

		async quote (symbol, type) {
			const s = await gate(symbol, type, true);
			const { name, price, previousClose, changePercent } = shape(s, type);
			const quote = { symbol: s, type, price, previousClose, change: round(price - previousClose, 4), changePercent, ...market(type), source: "demo" };
			if (name) quote.name = name;
			return quote;
		},

		async history (symbol, type) {
			const s = await gate(symbol, type, false);
			const { values } = shape(s, type);
			const end = market(type).time;
			return values.map((v, i) => ({ t: end - (values.length - 1 - i) * DAY, v }));
		}
	};
}

module.exports = { createDemoProvider, DEMO_SYMBOLS };
