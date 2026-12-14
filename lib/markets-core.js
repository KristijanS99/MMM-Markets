/**
 * MMM-Markets: pure logic shared by the browser side and the tests.
 * No DOM, no network. Loaded as a plain script in MagicMirror² (global
 * `MarketsCore`) and with `require` in Node.
 */
(function (root, factory) {
	const api = factory();
	if (typeof module === "object" && module.exports) {
		module.exports = api;
	} else {
		root.MarketsCore = api;
	}
}(typeof globalThis === "undefined" ? this : globalThis, function () {
	const DASH = "–";
	const MINUS = "−";
	const MINUTE = 60 * 1000;
	const DAY = 24 * 60 * MINUTE;

	/**
	 * Rounds to one decimal, the precision changes are shown with.
	 * @param {number} pct A percent change.
	 * @returns {number} The rounded value (never -0).
	 */
	function roundPercent (pct) {
		const r = Math.round(pct * 10) / 10;
		return r === 0 ? 0 : r;
	}

	/**
	 * The direction of a change as it will be shown: a change that rounds to
	 * 0.0% is flat.
	 * @param {number} pct A percent change.
	 * @returns {"up"|"down"|"flat"} The direction.
	 */
	function direction (pct) {
		if (!Number.isFinite(pct)) return "flat";
		const r = roundPercent(pct);
		return r > 0 ? "up" : r < 0 ? "down" : "flat";
	}

	/**
	 * Formats a percent change: "+1.8%", "−2.3%", "0.0%".
	 * @param {number} pct A percent change.
	 * @returns {string} The text.
	 */
	function formatPercent (pct) {
		if (!Number.isFinite(pct)) return DASH;
		const r = roundPercent(pct);
		const sign = r > 0 ? "+" : r < 0 ? MINUS : "";
		return `${sign}${Math.abs(r).toFixed(1)}%`;
	}

	/**
	 * Formats a price: grouped without decimals from 1000, four decimals for
	 * exchange rates under 10, two decimals otherwise; a price under 1 keeps
	 * up to four significant digits.
	 * @param {number} value The price.
	 * @param {{locale?: string, type?: string}} [options] Locale and symbol type.
	 * @returns {string} The text.
	 */
	function formatPrice (value, options = {}) {
		if (value === null || value === undefined || !Number.isFinite(value)) return DASH;
		const locale = options.locale || "en-GB";
		const abs = Math.abs(value);
		let digits = 2;
		if (abs >= 1000) digits = 0;
		else if (options.type === "currency" && abs < 10) digits = 4;
		let most = digits;
		if (abs > 0 && abs < 1) {
			// Up to four significant digits: the first one sits `lead` places after the point.
			const lead = -Math.floor(Math.log10(abs));
			most = Math.min(Math.max(lead + 3, digits), 20);
		}
		return value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: most });
	}

	/**
	 * Formats a clock time, "14:32".
	 * @param {number} time Epoch milliseconds.
	 * @param {{locale?: string, hour12?: boolean, timeZone?: string}} [options] Formatting options.
	 * @returns {string} The text.
	 */
	function formatTime (time, options = {}) {
		return new Date(time).toLocaleTimeString(options.locale || "en-GB", {
			hour: options.hour12 ? "numeric" : "2-digit",
			minute: "2-digit",
			hour12: Boolean(options.hour12),
			timeZone: options.timeZone
		});
	}

	/**
	 * Formats a short day, "9 Nov".
	 * @param {number} time Epoch milliseconds.
	 * @param {{locale?: string, timeZone?: string}} [options] Formatting options.
	 * @returns {string} The text.
	 */
	function formatDay (time, options = {}) {
		return new Date(time).toLocaleDateString(options.locale || "en-GB", { day: "numeric", month: "short", timeZone: options.timeZone });
	}

	/**
	 * Formats a weekday and time, "Mon 15:30".
	 * @param {number} time Epoch milliseconds.
	 * @param {{locale?: string, hour12?: boolean, timeZone?: string}} [options] Formatting options.
	 * @returns {string} The text.
	 */
	function formatWeekdayTime (time, options = {}) {
		const day = new Date(time).toLocaleDateString(options.locale || "en-GB", { weekday: "short", timeZone: options.timeZone });
		return `${day} ${formatTime(time, options)}`;
	}

	/**
	 * Labels for a chart's time axis: the first, middle and last day.
	 * @param {{t: number, v: number}[]} history The series.
	 * @param {{locale?: string, timeZone?: string}} [options] Formatting options.
	 * @returns {string[]} Zero or three labels.
	 */
	function axisLabels (history, options = {}) {
		if (!Array.isArray(history) || history.length === 0) return [];
		const first = history[0].t;
		const last = history[history.length - 1].t;
		return [first, first + (last - first) / 2, last].map((t) => formatDay(t, options));
	}

	/**
	 * How many whole days a history spans.
	 * @param {{t: number}[]} history The series.
	 * @returns {number} Days.
	 */
	function spanDays (history) {
		if (!Array.isArray(history) || history.length < 2) return 0;
		return Math.round((history[history.length - 1].t - history[0].t) / DAY);
	}

	/**
	 * Builds the SVG path data of a sparkline. The lowest value sits `pad`
	 * above the bottom, the highest `pad` below the top; a flat series or a
	 * single point is a horizontal line through the middle.
	 * @param {number[]} values The series, oldest first.
	 * @param {number} width The drawing width.
	 * @param {number} height The drawing height.
	 * @param {number} [pad] Vertical padding.
	 * @returns {{line: string, area: string, last: number[]}|null} Path data, or null when there is nothing to draw.
	 */
	function sparkline (values, width, height, pad = 2) {
		if (!Array.isArray(values)) return null;
		let v = values.filter((x) => Number.isFinite(x));
		if (v.length === 0) return null;
		if (v.length === 1) v = [v[0], v[0]];
		const min = Math.min(...v);
		const max = Math.max(...v);
		const n = v.length;
		const round = (x) => Math.round(x * 10) / 10;
		const pts = v.map((y, i) => [
			round((i / (n - 1)) * width),
			round(max === min ? height / 2 : height - pad - ((y - min) / (max - min)) * (height - 2 * pad))
		]);
		const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join("");
		const area = `${line}L${width} ${height}L0 ${height}Z`;
		return { line, area, last: pts[pts.length - 1] };
	}

	/**
	 * Whether a quote is too old to trust. Stocks during market hours: older
	 * than three updates (at least 15 minutes). Stocks while the market is
	 * closed and end-of-day prices: older than four days (a long weekend plus
	 * a holiday). Daily reference rates: older than five days (Easter, when
	 * Thursday's rate stands until Tuesday's).
	 * @param {{type?: string, marketOpen?: boolean, endOfDay?: boolean, time?: number}|null} quote The quote.
	 * @param {number} now Epoch milliseconds.
	 * @param {number} updateInterval The module's update interval in milliseconds.
	 * @returns {boolean} True when stale.
	 */
	function isStale (quote, now, updateInterval) {
		if (!quote || !Number.isFinite(quote.time)) return true;
		const age = now - quote.time;
		if (quote.type === "stock" && quote.marketOpen && !quote.endOfDay) {
			return age > Math.max(3 * updateInterval, 15 * MINUTE);
		}
		if (quote.type === "stock") return age > 4 * DAY;
		return age > 5 * DAY;
	}

	/** Names of stock sources as their terms ask to be credited. */
	const CREDIT_NAMES = { tiingo: "Tiingo", alphavantage: "Alpha Vantage" };

	/**
	 * What the footer says, as translation keys and values. Left: the market
	 * state, or for a list of currencies only "Reference rates" (with the ECB
	 * when its rates are shown), or nothing when no symbol has a price.
	 * Right: "Demo data", the credit for the data shown ("Data: Tiingo",
	 * "Data: Alpha Vantage, ECB", "Rates: ECB") and the time.
	 * @param {{type: string, source?: string, marketOpen?: boolean, nextOpen?: number, endOfDay?: boolean, time: number}[]} quotes The quotes shown.
	 * @param {{networkError?: boolean, demo?: boolean}} [state] Whether the connection is lost, and whether the config asks for the demo.
	 * @returns {{left: {key: string, when?: number}|null, demo: boolean, credit: {key: string, sources: string}|null, time: {key: string, when?: number}}} The parts.
	 */
	function footerParts (quotes, { networkError = false, demo = false } = {}) {
		const stocks = quotes.filter((q) => q.type === "stock");
		const currencies = quotes.filter((q) => q.type === "currency");
		const allClosed = stocks.length > 0 && stocks.every((q) => !q.marketOpen);
		const ecb = currencies.some((q) => q.source === "ecb");

		let left = null;
		if (networkError) {
			left = { key: "CONNECTION_LOST" };
		} else if (allClosed) {
			const next = Math.min(...stocks.map((q) => q.nextOpen).filter(Number.isFinite));
			left = Number.isFinite(next) ? { key: "MARKET_CLOSED_OPENS", when: next } : { key: "MARKET_CLOSED" };
		} else if (stocks.length > 0) {
			left = { key: "MARKET_OPEN" };
		} else if (currencies.length > 0) {
			left = { key: ecb ? "EXCHANGE_RATES_ECB" : "EXCHANGE_RATES" };
		}

		const creditEcb = ecb && !(left && left.key === "EXCHANGE_RATES_ECB");
		const names = [...new Set(stocks.map((q) => CREDIT_NAMES[q.source]).filter(Boolean))];
		let credit = null;
		if (names.length > 0) credit = { key: "DATA", sources: [...names, ...(creditEcb ? ["ECB"] : [])].join(", ") };
		else if (creditEcb) credit = { key: "RATES", sources: "ECB" };

		// Closing prices say when they are from, even while the market is open.
		const closing = allClosed || (stocks.length > 0 && stocks.every((q) => q.endOfDay));
		const time = closing && !networkError
			? { key: "LAST_PRICE", when: Math.max(...stocks.map((q) => q.time)) }
			: { key: "UPDATED" };

		return { left, demo: demo || quotes.some((q) => q.source === "demo"), credit, time };
	}

	/** Statuses that replace a good item; every other failure keeps it. */
	const REPLACES_GOOD = ["ok", "unknown", "needs-key", "rejected"];

	/**
	 * Merges a helper's answer into the items the module shows. A good item
	 * stays through every failure except an unknown symbol, a missing key and
	 * a rejected key; a good quote that came without a history keeps the
	 * previous one.
	 * @param {Map<string, object>} previous The items so far, by "type:symbol".
	 * @param {{symbol: string, type: string, status: string, history?: object[]}[]} incoming The answer's items.
	 * @returns {Map<string, object>} A new map.
	 */
	function mergeItems (previous, incoming) {
		const merged = new Map(previous);
		for (const item of incoming) {
			const key = `${item.type}:${item.symbol}`;
			const before = merged.get(key);
			const good = before && before.status === "ok";
			if (!REPLACES_GOOD.includes(item.status) && good) continue;
			if (item.status === "ok" && good && (!Array.isArray(item.history) || item.history.length === 0)) {
				merged.set(key, { ...item, history: endHistoryAtQuote(before.history, item.quote) });
				continue;
			}
			merged.set(key, item);
		}
		return merged;
	}

	let newYorkDates = null;

	/**
	 * The day a moment counts for: for stocks the trading date in New York
	 * ("2026-12-08"), for everything else the UTC day.
	 * @param {number} time Epoch milliseconds.
	 * @param {string} [type] The symbol type.
	 * @returns {string|number} The day.
	 */
	function dayOf (time, type) {
		if (type !== "stock") return Math.floor(time / DAY);
		if (!newYorkDates) newYorkDates = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
		return newYorkDates.format(new Date(time));
	}

	/**
	 * Makes a history end at the quote: the quote replaces the last point when
	 * both fall on the same day (for stocks the trading date in New York, for
	 * currencies the UTC day), otherwise it is appended.
	 * @param {{t: number, v: number}[]} history The series, oldest first.
	 * @param {{type?: string, price?: number, time?: number}|null} quote The latest quote.
	 * @returns {{t: number, v: number}[]} A new series.
	 */
	function endHistoryAtQuote (history, quote) {
		const series = Array.isArray(history) ? history.slice() : [];
		if (!quote || !Number.isFinite(quote.price) || !Number.isFinite(quote.time)) return series;
		const point = { t: quote.time, v: quote.price };
		const last = series[series.length - 1];
		if (last && dayOf(last.t, quote.type) === dayOf(quote.time, quote.type)) series[series.length - 1] = point;
		else if (!last || last.t < quote.time) series.push(point);
		return series;
	}

	// Currency names by locale, made once per locale; null where Intl has none.
	const currencyNames = new Map();
	const namesFor = (locale) => {
		// "de_DE" is how some configs write "de-DE".
		const key = String(locale || "en").replace(/_/g, "-");
		if (!currencyNames.has(key)) {
			let names = null;
			if (typeof Intl.DisplayNames === "function") {
				try {
					names = new Intl.DisplayNames([key, "en"], { type: "currency", fallback: "none" });
				} catch {
					// Not a usable locale: English names instead.
					names = key === "en" ? null : namesFor("en");
				}
			}
			currencyNames.set(key, names);
		}
		return currencyNames.get(key);
	};

	// ISO codes that name no real currency.
	const PLACEHOLDERS = new Set(["XXX", "XTS"]);

	/**
	 * A currency's name in a language, in English where the language has
	 * none for it.
	 * @param {string} code The currency code.
	 * @param {string} locale The language.
	 * @returns {string|undefined} The name.
	 */
	const currencyName = (code, locale) => {
		if (PLACEHOLDERS.has(code)) return undefined;
		const names = namesFor(locale);
		const english = namesFor("en");
		return (names && names.of(code)) || (english && english.of(code));
	};

	/**
	 * A currency pair's name in the mirror's language: both currencies,
	 * joined by " / " ("EUR/USD" in English is "Euro / US Dollar").
	 * @param {string} symbol The pair, such as "EUR/USD".
	 * @param {string} [locale] The mirror's language.
	 * @returns {string} The name, or "" for a pair that is not two known currencies.
	 */
	function pairName (symbol, locale) {
		const codes = String(symbol || "").toUpperCase().split("/");
		if (codes.length !== 2 || !codes.every((code) => /^[A-Z]{3}$/.test(code))) return "";
		const parts = codes.map((code) => currencyName(code, locale));
		return parts.every(Boolean) ? parts.join(" / ") : "";
	}

	return { mergeItems, endHistoryAtQuote, footerParts, direction, formatPercent, formatPrice, formatTime, formatDay, formatWeekdayTime, axisLabels, spanDays, sparkline, isStale, pairName };
}));
