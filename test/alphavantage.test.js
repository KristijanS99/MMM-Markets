const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createAlphaVantageProvider, alphaVantageBudget } = require("../providers/alphavantage.js");
const { fakeFetch } = require("./fake-fetch.js");

const KEY = "AV-TEST-KEY-456";
const hour = 60 * 60 * 1000;
// Wednesday 9 December 2026, 10:00 in New York.
const now = Date.UTC(2026, 11, 9, 15);

const series = {
	"Meta Data": { "1. Information": "Daily Prices (open, high, low, close) and Volumes", "2. Symbol": "IBM", "3. Last Refreshed": "2026-12-08", "4. Output Size": "Compact", "5. Time Zone": "US/Eastern" },
	"Time Series (Daily)": {
		"2026-12-08": { "1. open": "200.0", "2. high": "202.0", "3. low": "199.0", "4. close": "201.50", "5. volume": "100" },
		"2026-12-07": { "1. open": "198.0", "2. high": "199.5", "3. low": "197.0", "4. close": "199.00", "5. volume": "100" },
		"2026-10-01": { "1. open": "150.0", "2. high": "151.0", "3. low": "149.0", "4. close": "150.00", "5. volume": "100" }
	}
};

const av = (body = series, status = 200) => fakeFetch(() => ({ status, body }));
const provider = (fetch, t = now, budget) => createAlphaVantageProvider({ key: KEY, fetch, now: () => t, ...(budget ? { budget } : {}) });

test("asks for the compact daily series", async () => {
	const fetch = av();
	await provider(fetch).quote("ibm", "stock");
	assert.deepEqual(fetch.urls, [`https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=IBM&outputsize=compact&apikey=${KEY}`]);
	assert.ok(fetch.calls[0].init.signal instanceof AbortSignal);
});

test("the quote is the latest close against the one before, end-of-day", async () => {
	const q = await provider(av()).quote("IBM", "stock");
	assert.equal(q.symbol, "IBM");
	assert.equal(q.price, 201.5);
	assert.equal(q.previousClose, 199);
	assert.ok(Math.abs(q.changePercent - (2.5 / 199) * 100) < 1e-9);
	assert.equal(q.time, Date.UTC(2026, 11, 8, 21));
	assert.equal(q.endOfDay, true);
	assert.equal(q.marketOpen, true);
	assert.equal(q.source, "alphavantage");
});

test("the history is the last ~30 days, oldest first", async () => {
	const h = await provider(av()).history("IBM", "stock");
	assert.deepEqual(h.map((p) => p.v), [199, 201.5]);
});

test("one request per symbol per day, for quote and history together", async () => {
	let t = now;
	const fetch = av();
	const p = createAlphaVantageProvider({ key: KEY, fetch, now: () => t });
	await Promise.all([p.quote("IBM", "stock"), p.history("IBM", "stock")]);
	t = Date.UTC(2026, 11, 9, 23, 59);
	await p.quote("IBM", "stock");
	await p.history("IBM", "stock");
	assert.equal(fetch.calls.length, 1);
	t = Date.UTC(2026, 11, 10, 0, 0);
	await p.quote("IBM", "stock");
	assert.equal(fetch.calls.length, 2);
});

test("\"Error Message\" is an unknown symbol, kept for the day", async () => {
	const fetch = av({ "Error Message": "Invalid API call. Please retry or visit the documentation (https://www.alphavantage.co/documentation/) for TIME_SERIES_DAILY." });
	const p = provider(fetch);
	await assert.rejects(p.quote("NOPE", "stock"), { code: "UNKNOWN_SYMBOL" });
	await assert.rejects(p.quote("NOPE", "stock"), { code: "UNKNOWN_SYMBOL" });
	assert.equal(fetch.calls.length, 1);
});

test("a \"Note\" or \"Information\" about the daily limit uses up the day", async () => {
	for (const body of [{ Note: "Our standard API rate limit is 25 requests per day." }, { Information: "We have detected your API key as … 25 requests per day." }, { Information: "You have reached the daily limit." }]) {
		const budget = alphaVantageBudget(() => now);
		const fetch = av(body);
		const p = provider(fetch, now, budget);
		await assert.rejects(p.quote("IBM", "stock"), { code: "RATE_LIMITED" });
		await assert.rejects(p.quote("MSFT", "stock"), { code: "RATE_LIMITED" });
		assert.equal(fetch.calls.length, 1);
	}
});

test("any other \"Note\" or \"Information\" is a rate limit that leaves the day's budget", async () => {
	for (const body of [{ Note: "Thank you for using Alpha Vantage! Please consider spreading out your free API requests more sparingly (1 request per second)." }, { Information: "Please slow down." }]) {
		const budget = alphaVantageBudget(() => now);
		const fetch = av(body);
		const p = provider(fetch, now, budget);
		await assert.rejects(p.quote("IBM", "stock"), { code: "RATE_LIMITED" });
		await assert.rejects(p.quote("MSFT", "stock"), { code: "RATE_LIMITED" });
		assert.equal(fetch.calls.length, 2);
		assert.equal(budget.remaining("day"), 23);
	}
});

test("symbols are asked for one at a time", async () => {
	let inFlight = 0;
	let most = 0;
	const fetch = async () => {
		inFlight += 1;
		most = Math.max(most, inFlight);
		await new Promise((resolve) => setImmediate(resolve));
		inFlight -= 1;
		return { status: 200, ok: true, text: async () => JSON.stringify(series) };
	};
	const p = provider(fetch);
	const quotes = await Promise.all(["IBM", "MSFT", "AAPL"].map((s) => p.quote(s, "stock")));
	assert.equal(quotes.length, 3);
	assert.equal(most, 1);
});

test("a failed request does not stop the next one", async () => {
	let calls = 0;
	const fetch = async () => {
		calls += 1;
		if (calls === 1) throw new TypeError("down");
		return { status: 200, ok: true, text: async () => JSON.stringify(series) };
	};
	const p = provider(fetch);
	const [a, b] = await Promise.allSettled([p.quote("IBM", "stock"), p.quote("MSFT", "stock")]);
	assert.equal(a.status, "rejected");
	assert.equal(b.status, "fulfilled");
});

test("the budget of 25 a day is kept and shared per key", async () => {
	let t = now;
	const budget = alphaVantageBudget(() => t);
	const fetch = av();
	const a = createAlphaVantageProvider({ key: KEY, fetch, now: () => t, budget });
	const b = createAlphaVantageProvider({ key: KEY, fetch, now: () => t, budget });
	for (let i = 0; i < 13; i++) await a.quote(`A${i}`, "stock");
	for (let i = 0; i < 12; i++) await b.quote(`B${i}`, "stock");
	await assert.rejects(b.quote("C", "stock"), { code: "RATE_LIMITED" });
	assert.equal(fetch.calls.length, 25);
	t += 24 * hour;
	await b.quote("C", "stock");
	assert.equal(fetch.calls.length, 26);
});

test("no error message ever holds the URL or the key", async () => {
	const cases = [
		provider(async (url) => { throw new TypeError(`fetch failed ${url}`); }),
		provider(av("<html>")),
		provider(av({}, 500)),
		provider(av({}, 429)),
		provider(av({ Information: `key ${KEY}` }))
	];
	for (const p of cases) {
		await assert.rejects(p.quote("IBM", "stock"), (error) => {
			assert.ok(!error.message.includes(KEY), error.message);
			assert.ok(!error.message.includes("alphavantage.co"), error.message);
			return true;
		});
	}
});

test("an \"Error Message\" about the key is a rejected key", async () => {
	const fetch = av({ "Error Message": "the parameter apikey is invalid or missing. Please claim your free API key on (https://www.alphavantage.co/support/#api-key)." });
	await assert.rejects(provider(fetch).quote("IBM", "stock"), { code: "KEY_REJECTED", source: "Alpha Vantage", message: "Alpha Vantage rejected the key." });
});
