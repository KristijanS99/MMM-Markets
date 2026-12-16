/**
 * The pieces of the recorded answers (test/fixtures/, see its README):
 * making up Tiingo's and Alpha Vantage's numbers, describing a request
 * without its key, and the shape of a body for the weekly comparison.
 */

const DAY = 24 * 60 * 60 * 1000;

/**
 * A number from 0 to 1 for a text, always the same (FNV-1a).
 * @param {string} text The text.
 * @returns {number} The number.
 */
function unit (text) {
	let h = 0x811c9dc5;
	for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
	return h / 0x100000000;
}

/**
 * Decimals a number or numeric string is written with.
 * @param {number|string} x The value.
 * @returns {number} The count.
 */
const decimalsOf = (x) => (String(x).split(".")[1] || "").length;
const round = (x, decimals) => Number(x.toFixed(decimals));

/**
 * A made-up close of a ticker on a day: a base from the ticker, two slow
 * waves over the days.
 * @param {string} ticker The ticker.
 * @param {number} day Days since 1970.
 * @returns {number} The close.
 */
function madeClose (ticker, day) {
	const base = 40 + Math.floor(unit(ticker) * 360);
	return base * (1 + 0.06 * Math.sin(day / 6 + unit(`${ticker}1`) * 6) + 0.02 * Math.sin(day / 1.9 + unit(`${ticker}2`) * 6));
}

const SIZE = new Set(["lastsize", "bidsize", "asksize"]);
// "1. open" (Alpha Vantage) and "adjOpen" (Tiingo) are both "open"-like.
const fieldOf = (key) => key.replace(/^\d+\.\s*/, "").replace(/\s+/g, "").toLowerCase();

/**
 * Made-up values for a row's numeric fields, keyed by field.
 * @param {string} ticker The ticker.
 * @param {number} day Days since 1970.
 * @param {string[]} keys The row's numeric keys.
 * @returns {Map<string, number>} Unrounded values.
 */
function madeRow (ticker, day, keys) {
	const close = madeClose(ticker, day);
	const open = close * (1 + 0.02 * (unit(`${ticker}${day}o`) - 0.5));
	const high = Math.max(open, close) * (1 + 0.01 * unit(`${ticker}${day}h`));
	const low = Math.min(open, close) * (1 - 0.01 * unit(`${ticker}${day}l`));
	const by = {
		open, high, low, close, mid: close, last: close, tngolast: close,
		prevclose: madeClose(ticker, day - 1),
		bidprice: close * 0.9995,
		askprice: close * 1.0005,
		volume: 1e6 + Math.floor(unit(`${ticker}${day}v`) * 5e7),
		divcash: 0,
		splitfactor: 1
	};
	const values = new Map();
	for (const key of keys) {
		const field = fieldOf(key);
		const plain = field.startsWith("adj") && field !== "adjvolume" ? field.slice(3) : field;
		if (field === "adjvolume") values.set(key, by.volume);
		else if (SIZE.has(field)) values.set(key, 1 + Math.floor(unit(`${ticker}${day}${field}`) * 500));
		else if (plain in by) values.set(key, by[plain]);
		// Anything else numeric is made up too: no real number is kept.
		else values.set(key, close * (0.5 + unit(`${ticker}${day}${field}`)));
	}
	return values;
}

/**
 * Rounds made-up values to each original's decimals, keeping low <= open,
 * close <= high after the rounding.
 * @param {Map<string, number>} values Unrounded values by key.
 * @param {object} original The real row (numbers or numeric strings).
 * @returns {Map<string, number>} Rounded values.
 */
function rounded (values, original) {
	const out = new Map([...values].map(([key, v]) => [key, round(v, decimalsOf(original[key]))]));
	for (const prefix of ["", "adj"]) {
		const get = (name) => [...out.keys()].find((k) => fieldOf(k) === `${prefix}${name}`);
		const [o, h, l, c] = ["open", "high", "low", "close"].map(get);
		const inner = [o, c].filter(Boolean).map((k) => out.get(k));
		if (h && inner.length) out.set(h, Math.max(out.get(h), ...inner));
		if (l && inner.length) out.set(l, Math.min(out.get(l), ...inner));
	}
	return out;
}

/**
 * Tiingo's answer with made-up numbers: rows (IEX quotes, daily prices) get
 * plausible prices and volumes; tickers, dates, timestamps, nulls and error
 * bodies stay.
 * @param {any} body The real body.
 * @param {string} [ticker] The ticker, for daily rows (which do not name it).
 * @returns {any} The body to keep.
 */
function scrubTiingo (body, ticker = "") {
	if (!Array.isArray(body)) return body;
	return body.map((row) => {
		if (!row || typeof row !== "object") return row;
		const name = String(row.ticker || ticker).toUpperCase();
		const day = Math.floor(Date.parse(row.date || row.timestamp) / DAY) || 0;
		const keys = Object.keys(row).filter((k) => typeof row[k] === "number");
		const values = rounded(madeRow(name, day, keys), row);
		return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, values.has(k) ? values.get(k) : v]));
	});
}

/**
 * Alpha Vantage's answer with made-up numbers: every time series' values
 * (numeric strings) are made up with the same decimals; "Meta Data", dates
 * and error bodies stay.
 * @param {any} body The real body.
 * @returns {any} The body to keep.
 */
function scrubAlphaVantage (body) {
	if (!body || typeof body !== "object" || Array.isArray(body)) return body;
	const ticker = String((body["Meta Data"] && body["Meta Data"]["2. Symbol"]) || "");
	return Object.fromEntries(Object.entries(body).map(([key, value]) => {
		if (!/time series/i.test(key) || !value || typeof value !== "object") return [key, value];
		return [key, Object.fromEntries(Object.entries(value).map(([date, row]) => {
			const keys = Object.keys(row).filter((k) => Number.isFinite(Number.parseFloat(row[k])));
			const values = rounded(madeRow(ticker, Math.floor(Date.parse(date) / DAY) || 0, keys), row);
			return [date, Object.fromEntries(Object.entries(row).map(([k, v]) => [k, values.has(k) ? values.get(k).toFixed(decimalsOf(v)) : v]))];
		}))];
	}));
}

/**
 * A request as kept in a recording: the method, path and query, without any
 * key or token parameter. Never the host's headers.
 * @param {string} url The URL.
 * @returns {string} "GET /path?query".
 */
function describeRequest (url) {
	const u = new URL(url);
	// Deleting rewrites the whole query (a comma becomes %2C): only when needed.
	for (const name of [...u.searchParams.keys()]) {
		if (/^(apikey|token)$/i.test(name)) u.searchParams.delete(name);
	}
	return `GET ${u.pathname}${u.search}`;
}

/**
 * The media type of a content-type header, without parameters.
 * @param {string|null} contentType The header.
 * @returns {string} Such as "application/json".
 */
const mediaType = (contentType) => String(contentType || "").split(";")[0].trim().toLowerCase();

const DATE_KEY = /^\d{4}-\d{2}-\d{2}/;
const isArrayShape = (s) => s !== null && typeof s === "object" && "[]" in s;

/**
 * Merges two shapes: null merges with anything, objects by key, arrays by
 * element; other differences become a union like "number|string".
 * @param {any} a A shape.
 * @param {any} b A shape.
 * @returns {any} The merged shape.
 */
function merge (a, b) {
	if (a === undefined || a === "null") return b;
	if (b === undefined || b === "null") return a;
	if (isArrayShape(a) && isArrayShape(b)) {
		return { "[]": a["[]"] === null ? b["[]"] : b["[]"] === null ? a["[]"] : merge(a["[]"], b["[]"]) };
	}
	if (typeof a === "object" && typeof b === "object" && !isArrayShape(a) && !isArrayShape(b)) {
		const out = {};
		for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) out[key] = merge(a[key], b[key]);
		return out;
	}
	const name = (s) => (typeof s === "string" ? s : isArrayShape(s) ? "array" : "object");
	return [...new Set([...name(a).split("|"), ...name(b).split("|")])].sort().join("|");
}

/**
 * The shape of a JSON value: object keys, value types and array element
 * shapes, never values. Keys that are dates (Alpha Vantage's series) count
 * as one key, "<date>".
 * @param {any} value The value.
 * @returns {any} "null", "number", "string", "boolean", {"[]": shape|null} or {key: shape}.
 */
function shapeOf (value) {
	if (value === null) return "null";
	if (Array.isArray(value)) return { "[]": value.length ? value.map(shapeOf).reduce(merge) : null };
	if (typeof value === "object") {
		const out = {};
		for (const key of Object.keys(value).sort()) {
			const name = DATE_KEY.test(key) ? "<date>" : key;
			out[name] = merge(out[name], shapeOf(value[key]));
		}
		return out;
	}
	return typeof value;
}

const kindOf = (s) => (typeof s === "string" ? s : isArrayShape(s) ? "array" : "object");
const summary = (s) => (isArrayShape(s) ? "array" : typeof s === "object" ? `{${Object.keys(s).join(", ")}}` : s);

/**
 * How a new shape differs from a recorded one. A value that is null on one
 * side is not a difference (a quote with no bid tonight); different values
 * never are.
 * @param {any} before The recorded shape.
 * @param {any} after The new shape.
 * @param {string} [at] Where in the body, for the messages.
 * @returns {string[]} One line per difference; empty when the shapes match.
 */
function shapeDifferences (before, after, at = "$") {
	if (before === "null" || after === "null") return [];
	if (kindOf(before) !== kindOf(after)) return [`${at}: ${kindOf(before)} became ${kindOf(after)}`];
	if (isArrayShape(before)) {
		const [b, a] = [before["[]"], after["[]"]];
		if (b === null && a === null) return [];
		if (b === null || a === null) return [`${at}[]: ${b === null ? "empty" : summary(b)} became ${a === null ? "empty" : summary(a)}`];
		return shapeDifferences(b, a, `${at}[]`);
	}
	if (typeof before === "object") {
		const out = [];
		for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
			if (!(key in after)) out.push(`${at}.${key}: missing`);
			else if (!(key in before)) out.push(`${at}.${key}: new`);
			else out.push(...shapeDifferences(before[key], after[key], `${at}.${key}`));
		}
		return out;
	}
	return [];
}

module.exports = { scrubTiingo, scrubAlphaVantage, describeRequest, mediaType, shapeOf, shapeDifferences };
