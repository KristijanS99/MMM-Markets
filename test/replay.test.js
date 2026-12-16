/**
 * The providers against recorded answers of the real services (see
 * test/fixtures/README.md): the real shapes, status codes and error bodies,
 * with Tiingo's and Alpha Vantage's numbers made up. Rate-limit answers
 * cannot be recorded without using up a plan: the hand-written tests in
 * tiingo.test.js and alphavantage.test.js cover them.
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readdirSync, readFileSync } = require("node:fs");
const path = require("node:path");
const { recording, replay, DIR } = require("./replay.js");
const { createTiingoProvider } = require("../providers/tiingo.js");
const { createAlphaVantageProvider } = require("../providers/alphavantage.js");
const { createFrankfurterProvider } = require("../providers/frankfurter.js");
const { closeOn } = require("../lib/exchange-hours.js");

const DAY = 24 * 60 * 60 * 1000;
// The path and query a provider asked for, without a key.
const asked = (url) => {
	const u = new URL(url);
	// Deleting rewrites the whole query (a comma becomes %2C): only when needed.
	if (u.searchParams.has("apikey")) u.searchParams.delete("apikey");
	return `${u.pathname}${u.search}`;
};
const isRequest = (rec) => (url) => `GET ${asked(url)}` === rec.request;
const at = (rec) => () => Date.parse(rec.recordedAt);

// Tiingo ----------------------------------------------------------------

const tiingo = {
	quote: recording("tiingo", "quote"),
	history: recording("tiingo", "history"),
	unknownQuote: recording("tiingo", "unknown-quote"),
	unknownHistory: recording("tiingo", "unknown-history"),
	rejectedKey: recording("tiingo", "rejected-key")
};
const tiingoProvider = (fetch, rec) => createTiingoProvider({ key: "tiingo-test-key-123", fetch, now: at(rec) });

test("Tiingo, recorded: AAPL and BRK.B come from one IEX request, each from its own row", async () => {
	const fetch = replay([[isRequest(tiingo.quote), tiingo.quote]]);
	const p = tiingoProvider(fetch, tiingo.quote);
	const [aapl, brk] = await Promise.all([p.quote("AAPL", "stock"), p.quote("BRK.B", "stock")]);
	assert.deepEqual(fetch.urls.map(asked), [tiingo.quote.request.slice(4)], "the provider asks exactly what was recorded");
	for (const [q, ticker] of [[aapl, "AAPL"], [brk, "BRK-B"]]) {
		const row = tiingo.quote.body.find((r) => r.ticker.toUpperCase() === ticker);
		assert.ok(row, `the recording has a row for ${ticker}`);
		assert.equal(q.price, row.tngoLast ?? row.last);
		assert.equal(q.previousClose, row.prevClose);
		assert.equal(q.source, "tiingo");
		assert.ok(!q.endOfDay, "the price came from IEX");
		assert.ok(Number.isFinite(q.changePercent));
		assert.ok(q.time <= Date.parse(tiingo.quote.recordedAt));
	}
});

test("Tiingo, recorded: the history is the daily closes, oldest first", async () => {
	const fetch = replay([[isRequest(tiingo.history), tiingo.history]]);
	const h = await tiingoProvider(fetch, tiingo.history).history("AAPL", "stock");
	assert.deepEqual(fetch.urls.map(asked), [tiingo.history.request.slice(4)], "the provider asks exactly what was recorded");
	const rows = tiingo.history.body;
	assert.ok(rows.length >= 15, "about 30 days of trading days were recorded");
	assert.deepEqual(h, rows.map((r) => ({ t: closeOn(r.date), v: r.close })).sort((a, b) => a.t - b.t));
});

test("Tiingo, recorded: an unknown ticker is an unknown symbol", async () => {
	const fetch = replay([[isRequest(tiingo.unknownQuote), tiingo.unknownQuote], [isRequest(tiingo.unknownHistory), tiingo.unknownHistory]]);
	await assert.rejects(tiingoProvider(fetch, tiingo.unknownQuote).quote("ZZZQXV", "stock"), { name: "UnknownSymbolError", code: "UNKNOWN_SYMBOL" });
	assert.deepEqual(fetch.urls.map(asked), [tiingo.unknownQuote.request.slice(4), tiingo.unknownHistory.request.slice(4)], "IEX first, then the end-of-day endpoint confirms");
});

test("Tiingo, recorded: a wrong key is a rejected key", async () => {
	const fetch = replay([[() => true, tiingo.rejectedKey]]);
	await assert.rejects(tiingoProvider(fetch, tiingo.rejectedKey).quote("AAPL", "stock"), { name: "KeyRejectedError", code: "KEY_REJECTED", source: "Tiingo" });
});

// Alpha Vantage -----------------------------------------------------------

const av = {
	daily: recording("alphavantage", "daily"),
	fakeKey: recording("alphavantage", "fake-key")
};
const avProvider = (fetch, rec) => createAlphaVantageProvider({ key: "AV-TEST-KEY-456", fetch, now: at(rec) });
const avFunction = (rec) => (url) => {
	const params = new URL(url).searchParams;
	const recorded = new URL(`https://x${rec.request.slice(4)}`).searchParams;
	return params.get("function") === recorded.get("function") && params.get("symbol") === recorded.get("symbol");
};

test("Alpha Vantage, recorded: IBM's latest close, the one before and ~30 days, from one request", async () => {
	const fetch = replay([[avFunction(av.daily), av.daily]]);
	const p = avProvider(fetch, av.daily);
	const q = await p.quote("IBM", "stock");
	const h = await p.history("IBM", "stock");
	assert.equal(fetch.calls.length, 1);
	const series = Object.entries(av.daily.body["Time Series (Daily)"]).sort(([a], [b]) => a.localeCompare(b));
	const [lastDate, last] = series.at(-1);
	assert.equal(q.symbol, "IBM");
	assert.equal(q.price, Number.parseFloat(last["4. close"]));
	assert.equal(q.previousClose, Number.parseFloat(series.at(-2)[1]["4. close"]));
	assert.equal(q.time, closeOn(lastDate));
	assert.equal(q.endOfDay, true);
	assert.ok(h.length >= 15 && h.length <= 25, `about 30 days of trading days (${h.length})`);
	assert.deepEqual(h.at(-1), { t: q.time, v: q.price });
	assert.ok(h.every((p, i) => i === 0 || p.t > h[i - 1].t), "oldest first");
	assert.ok(h[0].t >= Date.parse(av.daily.recordedAt) - 30 * DAY);
});

test("Alpha Vantage, recorded: a made-up key on the documentation's example still gets the series", async () => {
	// Alpha Vantage does not reject a made-up key for IBM, so its rejected-key
	// answer could not be recorded; the hand-written "Error Message" tests in
	// alphavantage.test.js cover it. This recording shows the weekly
	// comparison if Alpha Vantage starts rejecting such keys.
	const fetch = replay([[avFunction(av.fakeKey), av.fakeKey]]);
	const q = await avProvider(fetch, av.fakeKey).quote("IBM", "stock");
	assert.equal(q.symbol, "IBM");
	assert.equal(q.endOfDay, true);
});

// Frankfurter -------------------------------------------------------------

const ecb = {
	rates: recording("frankfurter", "rates"),
	unknown: recording("frankfurter", "unknown-currency")
};
const ecbProvider = (fetch, rec) => createFrankfurterProvider({ fetch, now: at(rec) });

test("Frankfurter, recorded: EUR/USD's latest rate, its change and ~30 days", async () => {
	const fetch = replay([[isRequest(ecb.rates), ecb.rates]]);
	const p = ecbProvider(fetch, ecb.rates);
	const q = await p.quote("EUR/USD", "currency");
	const h = await p.history("EUR/USD", "currency");
	assert.deepEqual(fetch.urls.map(asked), [ecb.rates.request.slice(4)], "the provider asks exactly what was recorded");
	const rows = [...ecb.rates.body].sort((a, b) => a.date.localeCompare(b.date));
	assert.equal(q.price, rows.at(-1).rate);
	assert.equal(q.previousClose, rows.at(-2).rate);
	assert.equal(q.source, "ecb");
	assert.ok(h.length >= 15 && h.length <= 25, `about 30 days of working days (${h.length})`);
	assert.deepEqual(h.map((p) => p.v), rows.map((r) => r.rate));
});

test("Frankfurter, recorded: an unknown currency is an unknown symbol", async () => {
	const fetch = replay([[isRequest(ecb.unknown), ecb.unknown]]);
	await assert.rejects(ecbProvider(fetch, ecb.unknown).quote("EUR/ABC", "currency"), { name: "UnknownSymbolError", code: "UNKNOWN_SYMBOL" });
});

// Every recording ---------------------------------------------------------

test("recordings hold no key, no token and no request header", () => {
	const files = readdirSync(DIR, { recursive: true }).filter((f) => f.endsWith(".json"));
	assert.ok(files.length >= 9, `found ${files.length} recordings`);
	for (const file of files) {
		const text = readFileSync(path.join(DIR, file), "utf8");
		const rec = JSON.parse(text);
		assert.deepEqual(Object.keys(rec.headers), ["content-type"], `${file}: only the answer's content type is kept`);
		assert.doesNotMatch(rec.request, /apikey|token/i, `${file}: the request names no key`);
		assert.doesNotMatch(text, /Authorization|apikey=\w/i, `${file}: no key or header`);
	}
});
