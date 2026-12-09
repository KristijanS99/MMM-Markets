const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createTiingoProvider, tiingoBudget } = require("../providers/tiingo.js");
const { fakeFetch } = require("./fake-fetch.js");

const KEY = "tiingo-test-key-123";
const minute = 60 * 1000;
// Wednesday 9 December 2026, 10:00 in New York: the market is open.
const open = Date.UTC(2026, 11, 9, 15);
// Saturday 12 December 2026, noon in New York.
const weekend = Date.UTC(2026, 11, 12, 17);

const iexRow = { ticker: "AAPL", timestamp: "2026-12-09T14:59:30+00:00", tngoLast: 214.2, last: 214.1, prevClose: 210, open: 211 };
const dailyRows = [
	{ date: "2026-12-07T00:00:00.000Z", close: 208, adjClose: 208 },
	{ date: "2026-12-08T00:00:00.000Z", close: 210, adjClose: 210 },
	{ date: "2026-12-04T00:00:00.000Z", close: 205, adjClose: 205 }
];

/**
 * Tiingo as the tests see it.
 * @param {{iex?: any, daily?: any, status?: number}} [answers] Bodies per endpoint, or one status for every request.
 * @returns {Function} A fake fetch.
 */
function tiingo ({ iex = [iexRow], daily = dailyRows, status = 200 } = {}) {
	return fakeFetch((url) => {
		if (status !== 200) return { status, body: { detail: "nope" } };
		if (url.includes("/iex/")) return { status: 200, body: iex };
		return { status: 200, body: daily };
	});
}

const provider = (fetch, now = open, extra = {}) => createTiingoProvider({ key: KEY, fetch, now: () => now, ...extra });

test("the quote comes from IEX, with the key only in the Authorization header", async () => {
	const fetch = tiingo();
	const q = await provider(fetch).quote("aapl", "stock");
	assert.deepEqual(fetch.urls, ["https://api.tiingo.com/iex/aapl"]);
	assert.equal(fetch.calls[0].init.headers.Authorization, `Token ${KEY}`);
	assert.ok(!fetch.urls.some((u) => u.includes(KEY)));
	assert.equal(q.symbol, "AAPL");
	assert.equal(q.price, 214.2);
	assert.equal(q.previousClose, 210);
	assert.ok(Math.abs(q.changePercent - 2) < 1e-9);
	assert.equal(q.time, Date.parse(iexRow.timestamp));
	assert.equal(q.marketOpen, true);
	assert.equal(q.source, "tiingo");
	assert.ok(fetch.calls[0].init.signal instanceof AbortSignal);
});

test("the history is ~30 days of daily closes from the end-of-day endpoint", async () => {
	const fetch = tiingo();
	const h = await provider(fetch).history("AAPL", "stock");
	assert.deepEqual(fetch.urls, ["https://api.tiingo.com/tiingo/daily/aapl/prices?startDate=2026-11-09"]);
	assert.deepEqual(h.map((p) => p.v), [205, 208, 210]);
	// The close at 16:00 in New York.
	assert.equal(h[2].t, Date.UTC(2026, 11, 8, 21));
});

test("while closed the quote says when the market opens", async () => {
	const q = await provider(tiingo(), weekend).quote("AAPL", "stock");
	assert.equal(q.marketOpen, false);
	assert.equal(q.nextOpen, Date.UTC(2026, 11, 14, 14, 30));
});

test("without a last price the daily closes stand in, as end-of-day", async () => {
	const q = await provider(tiingo({ iex: [] })).quote("AAPL", "stock");
	assert.equal(q.price, 210);
	assert.equal(q.previousClose, 208);
	assert.equal(q.time, Date.UTC(2026, 11, 8, 21));
	assert.equal(q.endOfDay, true);
});

test("quotes are kept ten minutes while open, an hour while closed", async () => {
	let t = open;
	const fetch = tiingo();
	const p = createTiingoProvider({ key: KEY, fetch, now: () => t });
	await p.quote("AAPL", "stock");
	t += 9 * minute;
	await p.quote("AAPL", "stock");
	assert.equal(fetch.calls.length, 1);
	t += minute;
	await p.quote("AAPL", "stock");
	assert.equal(fetch.calls.length, 2);

	t = weekend;
	await p.quote("AAPL", "stock");
	t += 59 * minute;
	await p.quote("AAPL", "stock");
	assert.equal(fetch.calls.length, 3);
	t += minute;
	await p.quote("AAPL", "stock");
	assert.equal(fetch.calls.length, 4);
});

test("an unknown ticker is an unknown symbol", async () => {
	await assert.rejects(provider(tiingo({ status: 404 })).quote("NOPE", "stock"), { code: "UNKNOWN_SYMBOL" });
	await assert.rejects(provider(tiingo({ iex: [], daily: [] })).quote("NOPE", "stock"), { code: "UNKNOWN_SYMBOL" });
	await assert.rejects(provider(tiingo({ iex: { detail: "Error: Ticker 'NOPE' not found" } })).quote("NOPE", "stock"), { code: "UNKNOWN_SYMBOL" });
	const fetch = tiingo();
	await assert.rejects(provider(fetch).quote("not a ticker!", "stock"), { code: "UNKNOWN_SYMBOL" });
	assert.equal(fetch.calls.length, 0);
});

test("a rejected key says so, without the key", async () => {
	for (const status of [401, 403]) {
		await assert.rejects(provider(tiingo({ status })).quote("AAPL", "stock"), (error) => {
			assert.equal(error.code, "KEY_REJECTED");
			assert.equal(error.message, "Tiingo rejected the key.");
			assert.equal(error.source, "Tiingo");
			return true;
		});
	}
});

test("429 is a rate limit; errors never name the URL or the key", async () => {
	await assert.rejects(provider(tiingo({ status: 429 })).quote("AAPL", "stock"), { code: "RATE_LIMITED" });
	const down = provider(async (url) => { throw new TypeError(`fetch failed: ${url} ${KEY}`); });
	await assert.rejects(down.quote("AAPL", "stock"), (error) => {
		assert.equal(error.code, "NETWORK");
		assert.ok(!error.message.includes(KEY) && !error.message.includes("http"));
		return true;
	});
});

test("the budget of 50 requests an hour is kept and shared", async () => {
	let t = open;
	const budget = tiingoBudget(() => t);
	const fetch = tiingo();
	const a = createTiingoProvider({ key: KEY, fetch, now: () => t, budget });
	const b = createTiingoProvider({ key: KEY, fetch, now: () => t, budget });
	for (let i = 0; i < 25; i++) {
		await a.quote(`A${i}`, "stock");
		await b.quote(`B${i}`, "stock");
	}
	assert.equal(fetch.calls.length, 50);
	await assert.rejects(a.quote("C", "stock"), { code: "RATE_LIMITED" });
	assert.equal(fetch.calls.length, 50);
	t += 60 * minute;
	await a.quote("C", "stock");
	assert.equal(fetch.calls.length, 51);
});

test("after the close the quote time is the close, not Tiingo's later refresh", async () => {
	const { footerParts, endHistoryAtQuote } = require("../lib/markets-core.js");
	// Tuesday 8 December 2026, 22:00 in New York (Wednesday in UTC).
	const evening = Date.UTC(2026, 11, 9, 3);
	const row = { ...iexRow, timestamp: "2026-12-09T02:30:00+00:00", tngoLast: 211 };
	const p = provider(tiingo({ iex: [row] }), evening);
	const q = await p.quote("AAPL", "stock");
	const close = Date.UTC(2026, 11, 8, 21);
	assert.equal(q.time, close);
	assert.deepEqual(footerParts([q]).time, { key: "LAST_PRICE", when: close });
	const h = endHistoryAtQuote(await p.history("AAPL", "stock"), q);
	assert.equal(h.length, 3);
	assert.deepEqual(h.at(-1), { t: close, v: 211 });
});

test("while open the quote time is Tiingo's timestamp", async () => {
	const q = await provider(tiingo(), open).quote("AAPL", "stock");
	assert.equal(q.time, Date.parse(iexRow.timestamp));
});

test("a 429 uses up the hour and later updates send nothing until the next hour", async () => {
	let t = open;
	let refuse = true;
	const fetch = fakeFetch((url) => (refuse ? { status: 429, body: { detail: "too many" } } : { status: 200, body: url.includes("/iex/") ? [iexRow] : dailyRows }));
	const budget = tiingoBudget(() => t);
	const p = createTiingoProvider({ key: KEY, fetch, now: () => t, budget });
	await assert.rejects(p.quote("AAPL", "stock"), { code: "RATE_LIMITED", source: "Tiingo" });
	assert.equal(fetch.calls.length, 1);
	assert.equal(budget.remaining("hour"), 0);
	assert.ok(budget.remaining("day") > 900);
	refuse = false;
	t += 30 * minute;
	await assert.rejects(p.quote("AAPL", "stock"), { code: "RATE_LIMITED" });
	await assert.rejects(p.quote("MSFT", "stock"), { code: "RATE_LIMITED" });
	await assert.rejects(p.history("MSFT", "stock"), { code: "RATE_LIMITED" });
	assert.equal(fetch.calls.length, 1);
	// 10:00 in New York is 15:00 UTC: the window ends at 16:00 UTC.
	t = open + 60 * minute;
	await p.quote("AAPL", "stock");
	assert.equal(fetch.calls.length, 2);
});

test("a body whose detail is about the token is a rejected key, at 200 or 4xx", async () => {
	for (const [status, detail] of [[200, "Invalid token."], [400, "Please supply a valid API key."], [400, "Authentication credentials were not provided."]]) {
		const fetch = fakeFetch(() => ({ status, body: { detail } }));
		await assert.rejects(provider(fetch).quote("AAPL", "stock"), { code: "KEY_REJECTED", source: "Tiingo", message: "Tiingo rejected the key." });
	}
});

test("a rejected key is kept for an hour for every symbol, not asked again each update", async () => {
	let t = open;
	const fetch = tiingo({ status: 401 });
	const p = createTiingoProvider({ key: KEY, fetch, now: () => t });
	await assert.rejects(p.quote("AAPL", "stock"), { code: "KEY_REJECTED" });
	assert.equal(fetch.calls.length, 1);
	t += 30 * minute;
	await assert.rejects(p.quote("AAPL", "stock"), { code: "KEY_REJECTED", source: "Tiingo" });
	await assert.rejects(p.quote("MSFT", "stock"), { code: "KEY_REJECTED" });
	await assert.rejects(p.history("MSFT", "stock"), { code: "KEY_REJECTED" });
	assert.equal(fetch.calls.length, 1);
	t += 30 * minute;
	await assert.rejects(p.quote("MSFT", "stock"), { code: "KEY_REJECTED" });
	assert.equal(fetch.calls.length, 2);
});

test("a share class is sent with a hyphen: BRK.B is brk-b", async () => {
	const fetch = tiingo();
	const p = provider(fetch);
	const q = await p.quote("BRK.B", "stock");
	await p.history("brk.b", "stock");
	assert.equal(q.symbol, "BRK.B");
	assert.deepEqual(fetch.urls, ["https://api.tiingo.com/iex/brk-b", "https://api.tiingo.com/tiingo/daily/brk-b/prices?startDate=2026-11-09"]);
});

test("while closed, a quote from after the last close is kept until the market opens", async () => {
	let t = weekend;
	// Friday 11 December, 21:30 in New York: after Friday's close.
	const fetch = tiingo({ iex: [{ ...iexRow, timestamp: "2026-12-12T02:30:00+00:00" }] });
	const p = createTiingoProvider({ key: KEY, fetch, now: () => t });
	await p.quote("AAPL", "stock");
	t += 26 * 60 * minute;
	await p.quote("AAPL", "stock");
	assert.equal(fetch.calls.length, 1);
	// Monday 14 December, 09:30 in New York.
	t = Date.UTC(2026, 11, 14, 14, 30);
	await p.quote("AAPL", "stock");
	assert.equal(fetch.calls.length, 2);
});
