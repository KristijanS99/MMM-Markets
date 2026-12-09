/**
 * The Alpha Vantage provider: stocks with the user's own Alpha Vantage key
 * (https://www.alphavantage.co).
 *
 * The free plan allows 25 requests a day and gives end-of-day prices, so a
 * symbol costs ONE request a day: the daily time series
 * (`function=TIME_SERIES_DAILY`, compact: the last 100 trading days) gives
 * the latest close, the close before it and the history at once, and is
 * kept until the next day (midnight UTC). A budget of 25 a day per key
 * stops the module before Alpha Vantage does. Symbols are asked for one at
 * a time.
 *
 * Alpha Vantage takes the key as a query parameter, so the URL is a secret:
 * it is never logged and never part of an error message (see `http.js`).
 */

const { UnknownSymbolError, RateLimitedError, KeyRejectedError } = require("./errors.js");
const { getJson, errorForStatus, unreadable } = require("./http.js");
const { createMemo } = require("./memo.js");
const { createBudget } = require("./budget.js");
const { closeOn, marketState } = require("../lib/exchange-hours.js");

const SOURCE = "Alpha Vantage";
const API = "https://www.alphavantage.co/query";
const DAY = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 30;
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;
const SERIES = "Time Series (Daily)";
// A "Note" or "Information" about the daily limit, not about a burst.
const DAILY_LIMIT = /per day|daily/i;

/**
 * The free plan's budget.
 * @param {() => number} now The clock.
 * @returns {object} A budget.
 */
function alphaVantageBudget (now = Date.now) {
	return createBudget({ source: SOURCE, limits: [{ per: "day", limit: 25 }], now });
}

/**
 * Creates the Alpha Vantage provider.
 * @param {{key: string, fetch?: Function, now?: () => number, budget?: object}} options The key, the fetch to use, the clock and the request budget (shared per key).
 * @returns {{name: string, quote: Function, history: Function}} The provider.
 */
function createAlphaVantageProvider ({ key, fetch = globalThis.fetch, now = Date.now, budget = alphaVantageBudget(now) }) {
	const memo = createMemo({ now });
	const nextDay = () => (Math.floor(now() / DAY) + 1) * DAY;

	const tickerOf = (symbol) => {
		const ticker = String(symbol || "").trim().toUpperCase();
		if (!TICKER.test(ticker)) throw new UnknownSymbolError(symbol);
		return ticker;
	};

	const load = async (ticker) => {
		budget.take();
		const url = `${API}?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(ticker)}&outputsize=compact&apikey=${encodeURIComponent(key)}`;
		const answer = await getJson(url, { source: SOURCE, fetch });
		if (!answer.ok) throw errorForStatus(answer.status, SOURCE);
		if (!answer.json || !answer.body || typeof answer.body !== "object") throw unreadable(SOURCE);
		const body = answer.body;
		// Errors come as 200 with one of these keys. Their text is not passed
		// on: it is Alpha Vantage's, and the module has its own words.
		const failure = body["Error Message"];
		if (failure) {
			// A bad key is reported the same way as a bad symbol; only the
			// text tells them apart.
			if (/api ?key/i.test(String(failure))) throw new KeyRejectedError(SOURCE);
			throw new UnknownSymbolError(ticker);
		}
		const notice = body.Note || body.Information;
		if (notice) {
			// Only a notice about the daily limit uses up the day; any other
			// (requests too close together) refuses this request alone.
			if (DAILY_LIMIT.test(String(notice))) {
				budget.exhaust();
				throw new RateLimitedError(`${SOURCE}: the requests for today are used up.`, SOURCE);
			}
			throw new RateLimitedError(`${SOURCE} refused: too many requests.`, SOURCE);
		}
		const series = body[SERIES];
		if (!series || typeof series !== "object") throw unreadable(SOURCE);
		const points = Object.entries(series)
			.map(([date, row]) => ({ t: closeOn(date), v: Number.parseFloat(row && row["4. close"]) }))
			.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
			.sort((a, b) => a.t - b.t);
		if (points.length === 0) throw new UnknownSymbolError(ticker);
		return points;
	};

	// One request at a time: Alpha Vantage refuses requests sent in a burst.
	let queue = Promise.resolve();
	const inTurn = (task) => {
		const turn = queue.then(task);
		queue = turn.catch(() => {});
		return turn;
	};

	const daily = (symbol) => {
		const ticker = tickerOf(symbol);
		return memo.get(ticker, () => inTurn(() => load(ticker)), {
			until: nextDay,
			errorUntil: (error) => (error.code === "UNKNOWN_SYMBOL" ? nextDay() : 0)
		}).then((points) => ({ ticker, points }));
	};

	return {
		name: "alphavantage",

		async quote (symbol) {
			const { ticker, points } = await daily(symbol);
			const last = points[points.length - 1];
			const before = points.length > 1 ? points[points.length - 2] : last;
			const change = last.v - before.v;
			return {
				symbol: ticker,
				type: "stock",
				price: last.v,
				previousClose: before.v,
				change,
				changePercent: before.v ? (change / before.v) * 100 : 0,
				time: last.t,
				...marketState(now()),
				// The free plan gives closing prices only.
				endOfDay: true,
				source: "alphavantage"
			};
		},

		async history (symbol) {
			const { points } = await daily(symbol);
			const from = now() - HISTORY_DAYS * DAY;
			return points.filter((p) => p.t >= from).map(({ t, v }) => ({ t, v }));
		}
	};
}

module.exports = { createAlphaVantageProvider, alphaVantageBudget };
