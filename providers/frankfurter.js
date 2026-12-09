/**
 * The Frankfurter provider: the European Central Bank's daily reference
 * rates for currency pairs, through Frankfurter's ECB route
 * (https://frankfurter.dev). No key needed.
 *
 * One request gives a pair's last ~30 days: the quote is the latest rate,
 * its change is against the rate of the previous published day, and the
 * history is the series. The ECB publishes once per working day at about
 * 16:00 Central European time, so a pair is asked for at most once an hour.
 */

const { UnknownSymbolError } = require("./errors.js");
const { getJson, errorForStatus, unreadable } = require("./http.js");
const { createMemo } = require("./memo.js");
const { parseDate, zonedTime } = require("../lib/exchange-hours.js");

const SOURCE = "Frankfurter";
const API = "https://api.frankfurter.dev/v2/providers/ecb/rates";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const HISTORY_DAYS = 30;
const PAIR = /^([A-Z]{3})\/([A-Z]{3})$/;

/**
 * The UTC date some days before a moment, "YYYY-MM-DD".
 * @param {number} time Epoch milliseconds.
 * @param {number} days Days back.
 * @returns {string} The date.
 */
function dateBefore (time, days) {
	return new Date(time - days * DAY).toISOString().slice(0, 10);
}

/**
 * Creates the Frankfurter provider.
 * @param {{fetch?: Function, now?: () => number}} [options] The fetch to use and the clock.
 * @returns {{name: string, quote: Function, history: Function}} The provider.
 */
function createFrankfurterProvider ({ fetch = globalThis.fetch, now = Date.now } = {}) {
	const memo = createMemo({ now });

	const pairOf = (symbol) => {
		const match = PAIR.exec(String(symbol || "").trim().toUpperCase());
		if (!match) throw new UnknownSymbolError(symbol);
		return { symbol: match[0], base: match[1], quote: match[2] };
	};

	const load = async (pair) => {
		const url = `${API}?from=${dateBefore(now(), HISTORY_DAYS)}&base=${pair.base}&quotes=${pair.quote}`;
		const answer = await getJson(url, { source: SOURCE, fetch });
		// An unknown currency is a 404 or a 422 ("invalid currency: ABC").
		if ([400, 404, 422].includes(answer.status)) throw new UnknownSymbolError(pair.symbol);
		if (!answer.ok) throw errorForStatus(answer.status, SOURCE);
		if (!answer.json || !Array.isArray(answer.body)) throw unreadable(SOURCE);
		const points = answer.body
			.filter((row) => row && row.quote === pair.quote && Number.isFinite(row.rate) && parseDate(row.date))
			.map((row) => ({ t: zonedTime(parseDate(row.date), 16, 0, "Europe/Berlin"), v: row.rate }))
			.sort((a, b) => a.t - b.t);
		if (points.length === 0) throw new UnknownSymbolError(pair.symbol);
		return points;
	};

	const series = (symbol) => {
		const pair = pairOf(symbol);
		return memo.get(`${pair.base}/${pair.quote}`, () => load(pair), {
			until: () => now() + HOUR,
			errorUntil: (error) => (error.code === "UNKNOWN_SYMBOL" ? now() + HOUR : 0)
		}).then((points) => ({ pair, points }));
	};

	return {
		name: "frankfurter",

		async quote (symbol, type) {
			const { pair, points } = await series(symbol);
			const last = points[points.length - 1];
			const previous = points.length > 1 ? points[points.length - 2] : last;
			const change = last.v - previous.v;
			return {
				symbol: pair.symbol,
				type,
				price: last.v,
				previousClose: previous.v,
				change,
				changePercent: previous.v ? (change / previous.v) * 100 : 0,
				time: last.t,
				// Reference rates have no trading session.
				marketOpen: false,
				source: "ecb"
			};
		},

		async history (symbol) {
			const { points } = await series(symbol);
			return points.map(({ t, v }) => ({ t, v }));
		}
	};
}

module.exports = { createFrankfurterProvider };
