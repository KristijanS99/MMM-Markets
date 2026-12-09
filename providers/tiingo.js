/**
 * The Tiingo provider: US stocks with the user's own Tiingo key
 * (https://www.tiingo.com).
 *
 * - The quote comes from Tiingo's IEX endpoint (`/iex/<ticker>`): Tiingo's
 *   last price and the previous close. It is asked for at most every ten
 *   minutes while the market is open and at most hourly while it is closed.
 *   When it has no price (a ticker IEX does not carry), the last two daily
 *   closes stand in.
 * - The history comes from the end-of-day endpoint
 *   (`/tiingo/daily/<ticker>/prices?startDate=…`): ~30 days of closes.
 *
 * The free plan allows 50 requests an hour and 1000 a day; a budget per key
 * keeps the module inside them. The key travels only in the
 * `Authorization: Token …` header, never in a URL, and is never logged.
 */

const { UnknownSymbolError, KeyRejectedError } = require("./errors.js");
const { getJson, errorForStatus, unreadable } = require("./http.js");
const { createMemo } = require("./memo.js");
const { createBudget } = require("./budget.js");
const { closeOn, isMarketOpen, marketState, nextOpen } = require("../lib/exchange-hours.js");

const SOURCE = "Tiingo";
const API = "https://api.tiingo.com";
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const HISTORY_DAYS = 30;
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;

const finite = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/**
 * The free plan's budget.
 * @param {() => number} now The clock.
 * @returns {object} A budget.
 */
function tiingoBudget (now = Date.now) {
	return createBudget({ source: SOURCE, limits: [{ per: "hour", limit: 50 }, { per: "day", limit: 1000 }], now });
}

/**
 * Creates the Tiingo provider.
 * @param {{key: string, fetch?: Function, now?: () => number, budget?: object}} options The key, the fetch to use, the clock and the request budget (shared per key).
 * @returns {{name: string, quote: Function, history: Function}} The provider.
 */
function createTiingoProvider ({ key, fetch = globalThis.fetch, now = Date.now, budget = tiingoBudget(now) }) {
	const memo = createMemo({ now });
	const headers = { Authorization: `Token ${key}`, "Content-Type": "application/json" };
	const keepUnknown = (error) => (error.code === "UNKNOWN_SYMBOL" ? now() + 6 * HOUR : 0);

	const tickerOf = (symbol) => {
		const ticker = String(symbol || "").trim().toUpperCase();
		if (!TICKER.test(ticker)) throw new UnknownSymbolError(symbol);
		return ticker;
	};

	const request = async (path, ticker) => {
		budget.take();
		const answer = await getJson(`${API}${path}`, { source: SOURCE, fetch, headers });
		if (answer.status === 401 || answer.status === 403) throw new KeyRejectedError(SOURCE);
		if (answer.status === 404) throw new UnknownSymbolError(ticker);
		if (!answer.ok) throw errorForStatus(answer.status, SOURCE);
		if (!answer.json) throw unreadable(SOURCE);
		if (!Array.isArray(answer.body)) {
			// Tiingo explains some refusals in a body like {"detail": "…"}.
			const detail = answer.body && typeof answer.body.detail === "string" ? answer.body.detail : "";
			if (/not found/i.test(detail)) throw new UnknownSymbolError(ticker);
			throw unreadable(SOURCE);
		}
		return answer.body;
	};

	const daily = (ticker) => memo.get(`daily:${ticker}`, async () => {
		const from = new Date(now() - HISTORY_DAYS * DAY).toISOString().slice(0, 10);
		const rows = await request(`/tiingo/daily/${encodeURIComponent(ticker.toLowerCase())}/prices?startDate=${from}`, ticker);
		const points = rows
			.filter((row) => row && finite(row.close) !== null && Number.isFinite(closeOn(row.date)))
			.map((row) => ({ t: closeOn(row.date), v: row.close }))
			.sort((a, b) => a.t - b.t);
		if (points.length === 0) throw new UnknownSymbolError(ticker);
		return points;
	}, { until: () => now() + 6 * HOUR, errorUntil: keepUnknown });

	const iex = (ticker) => memo.get(`iex:${ticker}`, async () => {
		const rows = await request(`/iex/${encodeURIComponent(ticker.toLowerCase())}`, ticker);
		return rows[0] || null;
	}, {
		until: () => (isMarketOpen(now()) ? now() + 10 * MINUTE : Math.min(nextOpen(now()), now() + HOUR)),
		errorUntil: keepUnknown
	});

	const make = (ticker, price, previousClose, time, extra) => {
		const change = price - previousClose;
		return {
			symbol: ticker,
			type: "stock",
			price,
			previousClose,
			change,
			changePercent: previousClose ? (change / previousClose) * 100 : 0,
			time,
			...marketState(now()),
			source: "tiingo",
			...extra
		};
	};

	return {
		name: "tiingo",

		async quote (symbol) {
			const ticker = tickerOf(symbol);
			const row = await iex(ticker);
			const price = row && (finite(row.tngoLast) ?? finite(row.last));
			const previous = row && finite(row.prevClose);
			if (price !== null && previous !== null) {
				const stamp = Date.parse(row.timestamp);
				return make(ticker, price, previous, Number.isFinite(stamp) ? stamp : now());
			}
			// No last price: the latest daily close, against the one before it.
			const points = await daily(ticker);
			const last = points[points.length - 1];
			const before = points.length > 1 ? points[points.length - 2] : last;
			return make(ticker, last.v, before.v, last.t, { endOfDay: true });
		},

		async history (symbol) {
			const points = await daily(tickerOf(symbol));
			return points.map(({ t, v }) => ({ t, v }));
		}
	};
}

module.exports = { createTiingoProvider, tiingoBudget };
