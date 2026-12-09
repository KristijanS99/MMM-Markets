const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createFrankfurterProvider } = require("../providers/frankfurter.js");

const now = Date.UTC(2026, 11, 9, 17);
const hour = 60 * 60 * 1000;

const rows = [
	{ date: "2026-12-07", base: "EUR", quote: "USD", rate: 1.08 },
	{ date: "2026-12-09", base: "EUR", quote: "USD", rate: 1.1016 },
	{ date: "2026-12-08", base: "EUR", quote: "USD", rate: 1.09 }
];

/**
 * A fetch that answers from a function and records the URLs.
 * @param {(url: string) => {status: number, body: any}} answer The answer.
 * @returns {Function & {urls: string[]}} The fetch.
 */
function fakeFetch (answer) {
	const urls = [];
	const fetch = async (url) => {
		urls.push(url);
		const { status, body } = answer(url);
		return { status, ok: status >= 200 && status < 300, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
	};
	fetch.urls = urls;
	return fetch;
}

test("asks the ECB route for ~30 days of the pair", async () => {
	const fetch = fakeFetch(() => ({ status: 200, body: rows }));
	const p = createFrankfurterProvider({ fetch, now: () => now });
	await p.quote("eur/usd", "currency");
	assert.deepEqual(fetch.urls, ["https://api.frankfurter.dev/v2/providers/ecb/rates?from=2026-11-09&base=EUR&quotes=USD"]);
});

test("the quote is the latest rate, its change against the previous day", async () => {
	const p = createFrankfurterProvider({ fetch: fakeFetch(() => ({ status: 200, body: rows })), now: () => now });
	const q = await p.quote("EUR/USD", "currency");
	assert.equal(q.symbol, "EUR/USD");
	assert.equal(q.type, "currency");
	assert.equal(q.price, 1.1016);
	assert.equal(q.previousClose, 1.09);
	assert.ok(Math.abs(q.change - 0.0116) < 1e-9);
	assert.ok(Math.abs(q.changePercent - 1.0642201834862) < 1e-9);
	// 16:00 in Frankfurt, 15:00 UTC in winter.
	assert.equal(q.time, Date.UTC(2026, 11, 9, 15));
	assert.equal(q.source, "ecb");
});

test("the history is the series, oldest first", async () => {
	const p = createFrankfurterProvider({ fetch: fakeFetch(() => ({ status: 200, body: rows })), now: () => now });
	const h = await p.history("EUR/USD", "currency");
	assert.deepEqual(h.map((x) => x.v), [1.08, 1.09, 1.1016]);
	assert.equal(h[0].t, Date.UTC(2026, 11, 7, 15));
});

test("quote and history share one request, kept for an hour", async () => {
	let t = now;
	const fetch = fakeFetch(() => ({ status: 200, body: rows }));
	const p = createFrankfurterProvider({ fetch, now: () => t });
	await Promise.all([p.quote("EUR/USD", "currency"), p.history("EUR/USD", "currency")]);
	t += 59 * 60 * 1000;
	await p.quote("EUR/USD", "currency");
	assert.equal(fetch.urls.length, 1);
	t = now + hour;
	await p.quote("EUR/USD", "currency");
	assert.equal(fetch.urls.length, 2);
});

test("an unknown currency is an unknown symbol", async () => {
	const fetch = fakeFetch(() => ({ status: 422, body: { status: 422, message: "invalid currency: ABC" } }));
	const p = createFrankfurterProvider({ fetch, now: () => now });
	await assert.rejects(p.quote("EUR/ABC", "currency"), { code: "UNKNOWN_SYMBOL" });
	await assert.rejects(p.quote("EUR/ABC", "currency"), { code: "UNKNOWN_SYMBOL" });
	assert.equal(fetch.urls.length, 1);
	const notFound = createFrankfurterProvider({ fetch: fakeFetch(() => ({ status: 404, body: {} })), now: () => now });
	await assert.rejects(notFound.quote("EUR/XYZ", "currency"), { code: "UNKNOWN_SYMBOL" });
	const empty = createFrankfurterProvider({ fetch: fakeFetch(() => ({ status: 200, body: [] })), now: () => now });
	await assert.rejects(empty.quote("EUR/XYZ", "currency"), { code: "UNKNOWN_SYMBOL" });
});

test("a symbol that is not a pair is unknown without a request", async () => {
	const fetch = fakeFetch(() => ({ status: 200, body: rows }));
	const p = createFrankfurterProvider({ fetch, now: () => now });
	await assert.rejects(p.quote("EURUSD", "currency"), { code: "UNKNOWN_SYMBOL" });
	assert.equal(fetch.urls.length, 0);
});

test("failures: rate limit, server error, network, unreadable", async () => {
	const at = (status, body) => createFrankfurterProvider({ fetch: fakeFetch(() => ({ status, body })), now: () => now });
	await assert.rejects(at(429, {}).quote("EUR/USD", "currency"), { code: "RATE_LIMITED" });
	await assert.rejects(at(503, {}).quote("EUR/USD", "currency"), { code: "NETWORK" });
	await assert.rejects(at(200, "<html>").quote("EUR/USD", "currency"), /could not be read/);
	const down = createFrankfurterProvider({ fetch: async () => { throw new TypeError("fetch failed"); }, now: () => now });
	await assert.rejects(down.quote("EUR/USD", "currency"), { code: "NETWORK", message: "Frankfurter cannot be reached." });
});

test("a failure is not kept: the next call asks again", async () => {
	let status = 503;
	const fetch = fakeFetch(() => ({ status, body: rows }));
	const p = createFrankfurterProvider({ fetch, now: () => now });
	await assert.rejects(p.quote("EUR/USD", "currency"));
	status = 200;
	assert.equal((await p.quote("EUR/USD", "currency")).price, 1.1016);
});
