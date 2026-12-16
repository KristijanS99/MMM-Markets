/**
 * The Tiingo provider: US stocks with the user's own Tiingo key
 * (https://www.tiingo.com).
 *
 * - The quote comes from Tiingo's IEX endpoint (`/iex/?tickers=a,b,c`):
 *   Tiingo's last price and the previous close. The quotes one update asks
 *   for go out as ONE request, and each ticker takes its own row from the
 *   answer. A ticker is asked for at most every ten
 *   minutes while the market is open and at most hourly while it is closed;
 *   once a quote refreshed after the last close is in, not again until the
 *   market opens. While closed, a quote is dated no later than the close.
 *   When it has no price (a ticker IEX does not carry, or one missing from
 *   the answer), the last two daily closes stand in; an unknown ticker is
 *   confirmed there.
 * - The history comes from the end-of-day endpoint
 *   (`/tiingo/daily/<ticker>/prices?startDate=…`): ~30 days of closes.
 *
 * The free plan allows 50 requests an hour and 1000 a day; a budget per key
 * keeps the module inside them. Histories leave the hour's last 6 requests
 * to the quotes (one batch every ten minutes), so that a long list of
 * stocks still gets its prices in the first hour; the histories that do not
 * fit load in a later hour. When Tiingo refuses anyway (429), the hour
 * counts as used up; a rejected key is not tried again for an hour. The key travels only in the
 * `Authorization: Token …` header, never in a URL, and is never logged.
 */

const { UnknownSymbolError, KeyRejectedError } = require("./errors.js");
const { getJson, errorForStatus, unreadable } = require("./http.js");
const { createMemo } = require("./memo.js");
const { createBudget } = require("./budget.js");
const { closeOn, isMarketOpen, lastClose, marketState, nextOpen } = require("../lib/exchange-hours.js");

const SOURCE = "Tiingo";
const API = "https://api.tiingo.com";
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const HISTORY_DAYS = 30;
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;
// The requests of an hour that histories leave to the quote batches: one
// every ten minutes while the market is open.
const QUOTE_RESERVE = 6;
// A refusal's "detail" that is about the key, not the ticker.
const KEY_DETAIL = /token|api key|auth/i;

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
	const nextHour = () => (Math.floor(now() / HOUR) + 1) * HOUR;
	// An unknown ticker is kept six hours; a refusal for too many requests
	// until the budget's hour ends.
	const keepError = (error) => {
		if (error.code === "UNKNOWN_SYMBOL") return now() + 6 * HOUR;
		if (error.code === "RATE_LIMITED") return nextHour();
		return 0;
	};

	const tickerOf = (symbol) => {
		const ticker = String(symbol || "").trim().toUpperCase();
		if (!TICKER.test(ticker)) throw new UnknownSymbolError(symbol);
		return ticker;
	};

	// Tiingo writes share classes with a hyphen: BRK.B is "brk-b".
	const pathTicker = (ticker) => ticker.toLowerCase().replace(/\./g, "-");

	// A rejected key is not tried again for an hour: every symbol would
	// otherwise spend a request on it at every update.
	let rejectedUntil = 0;
	const rejected = () => {
		rejectedUntil = now() + HOUR;
		return new KeyRejectedError(SOURCE);
	};

	const request = async (path, ticker, { keep } = {}) => {
		if (now() < rejectedUntil) throw new KeyRejectedError(SOURCE);
		budget.take({ keep });
		const answer = await getJson(`${API}${path}`, { source: SOURCE, fetch, headers });
		if (answer.status === 401 || answer.status === 403) throw rejected();
		if (answer.status === 429) {
			// Tiingo refuses for the rest of the hour: nothing more is sent until then.
			budget.exhaust("hour");
			throw errorForStatus(429, SOURCE);
		}
		// Tiingo explains some refusals in a body like {"detail": "…"}.
		const detail = answer.body && !Array.isArray(answer.body) && typeof answer.body.detail === "string" ? answer.body.detail : "";
		if ((answer.ok || (answer.status >= 400 && answer.status < 500)) && KEY_DETAIL.test(detail)) throw rejected();
		if (answer.status === 404) throw new UnknownSymbolError(ticker);
		if (!answer.ok) throw errorForStatus(answer.status, SOURCE);
		if (!answer.json) throw unreadable(SOURCE);
		if (!Array.isArray(answer.body)) {
			if (/not found/i.test(detail)) throw new UnknownSymbolError(ticker);
			throw unreadable(SOURCE);
		}
		return answer.body;
	};

	const daily = (ticker) => memo.get(`daily:${ticker}`, async () => {
		const from = new Date(now() - HISTORY_DAYS * DAY).toISOString().slice(0, 10);
		const rows = await request(`/tiingo/daily/${encodeURIComponent(pathTicker(ticker))}/prices?startDate=${from}`, ticker, { keep: { hour: QUOTE_RESERVE } });
		const points = rows
			.filter((row) => row && finite(row.close) !== null && Number.isFinite(closeOn(row.date)))
			.map((row) => ({ t: closeOn(row.date), v: row.close }))
			.sort((a, b) => a.t - b.t);
		if (points.length === 0) throw new UnknownSymbolError(ticker);
		return points;
	}, { until: () => now() + 6 * HOUR, errorUntil: keepError });

	// The IEX quotes asked for in the same turn of the event loop, sent
	// together as one request. Tickers that are the same to Tiingo (BRK.B
	// and BRK-B) are asked for once and share the row.
	let batch = null;
	const sendBatch = async (waiting) => {
		const tickers = [...new Set([...waiting.keys()].map(pathTicker))];
		let rows;
		try {
			rows = await request(`/iex/?tickers=${tickers.map((t) => encodeURIComponent(t)).join(",")}`, tickers.join(","));
		} catch (error) {
			// "Not found" for the batch: each ticker is confirmed on its own.
			if (error.code !== "UNKNOWN_SYMBOL") {
				for (const { reject } of waiting.values()) reject(error);
				return;
			}
			rows = [];
		}
		const byTicker = new Map(rows.filter((row) => row && typeof row.ticker === "string").map((row) => [pathTicker(row.ticker), row]));
		for (const [ticker, { resolve }] of waiting) resolve(byTicker.get(pathTicker(ticker)) || null);
	};
	const batched = (ticker) => new Promise((resolve, reject) => {
		if (!batch) {
			batch = new Map();
			setImmediate(() => {
				const waiting = batch;
				batch = null;
				// Whatever goes wrong, nobody is left waiting.
				sendBatch(waiting).catch((error) => {
					for (const { reject } of waiting.values()) reject(error);
				});
			});
		}
		batch.set(ticker, { resolve, reject });
	});

	const iex = (ticker) => memo.get(`iex:${ticker}`, () => batched(ticker), {
		until: (row) => {
			if (isMarketOpen(now())) return now() + 10 * MINUTE;
			// A quote refreshed after the last close already holds that close:
			// nothing changes until the market opens.
			const stamp = row ? Date.parse(row.timestamp) : Number.NaN;
			if (Number.isFinite(stamp) && stamp >= lastClose(now())) return nextOpen(now());
			return Math.min(nextOpen(now()), now() + HOUR);
		},
		errorUntil: keepError
	});

	/**
	 * When a quote is from. Tiingo's timestamp is its last refresh, which
	 * after the close can be hours later (and on the next UTC day): while the
	 * market is closed the price is the last close's, so it is dated no
	 * later than that close.
	 * @param {{timestamp?: string}} row Tiingo's IEX row.
	 * @returns {number} Epoch milliseconds.
	 */
	const quoteTime = (row) => {
		const parsed = Date.parse(row.timestamp);
		const stamp = Number.isFinite(parsed) ? parsed : now();
		return isMarketOpen(now()) ? stamp : Math.min(stamp, lastClose(now()));
	};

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
				return make(ticker, price, previous, quoteTime(row));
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
