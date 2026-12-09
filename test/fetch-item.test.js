const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fetchItem, statusFor, reportFor } = require("../lib/fetch-item.js");
const { createHistoryCache } = require("../lib/history-cache.js");
const { UnknownSymbolError, NetworkError, RateLimitedError, MissingKeyError, KeyRejectedError } = require("../providers/errors.js");

const quote = { symbol: "AAPL", type: "stock", price: 212.44, time: Date.UTC(2026, 11, 9, 14), marketOpen: true };
const history = [
	{ t: Date.UTC(2026, 11, 8, 14), v: 210 },
	{ t: Date.UTC(2026, 11, 9, 13), v: 211 }
];

/**
 * A provider whose answers the test chooses.
 * @param {{quote?: Function, history?: Function}} calls The answers.
 * @returns {object} The provider.
 */
function stub (calls = {}) {
	return {
		name: "stub",
		quote: calls.quote || (async () => quote),
		history: calls.history || (async () => history)
	};
}

const run = (provider, histories = createHistoryCache()) => fetchItem({ provider, histories, historyKey: "stub:stock:AAPL", symbol: "AAPL", type: "stock" });

test("errors map to the states the module shows", () => {
	assert.equal(statusFor(new UnknownSymbolError("X")), "unknown");
	assert.equal(statusFor(new NetworkError("down")), "network");
	assert.equal(statusFor(new RateLimitedError("slow down")), "limited");
	assert.equal(statusFor(new MissingKeyError("stock")), "needs-key");
	assert.equal(statusFor(new KeyRejectedError("Tiingo")), "rejected");
	assert.equal(statusFor(new Error("boom")), "error");
});

test("a rejected key names its source, and no message", async () => {
	const item = await run(stub({ quote: async () => { throw new KeyRejectedError("Tiingo"); } }));
	assert.equal(item.status, "rejected");
	assert.equal(item.source, "Tiingo");
	assert.equal(item.message, undefined);
});

test("a rate limit is its own error", () => {
	const error = new RateLimitedError("slow down");
	assert.equal(error.code, "RATE_LIMITED");
	assert.ok(error instanceof Error);
});

test("a good answer is ok", async () => {
	const item = await run(stub());
	assert.equal(item.status, "ok");
	assert.equal(item.quote, quote);
	assert.equal(item.symbol, "AAPL");
	assert.equal(item.type, "stock");
});

test("a failed quote gives the status of its error", async () => {
	for (const [error, status] of [
		[new UnknownSymbolError("AAPL"), "unknown"],
		[new NetworkError("down"), "network"],
		[new RateLimitedError("slow"), "limited"],
		[new Error("boom"), "error"]
	]) {
		const item = await run(stub({ quote: async () => { throw error; } }));
		assert.equal(item.status, status);
		assert.equal(item.quote, undefined);
	}
});

test("an unexpected error carries its message", async () => {
	const item = await run(stub({ quote: async () => { throw new Error("boom"); } }));
	assert.equal(item.message, "boom");
});

test("a failed history does not discard a good quote", async () => {
	const item = await run(stub({ history: async () => { throw new NetworkError("down"); } }));
	assert.equal(item.status, "ok");
	assert.equal(item.quote, quote);
	assert.deepEqual(item.history, []);
});

test("a failed quote with a good history gives the quote's status", async () => {
	const item = await run(stub({ quote: async () => { throw new RateLimitedError("slow"); } }));
	assert.equal(item.status, "limited");
});

test("the history ends at the quote", async () => {
	const item = await run(stub());
	assert.deepEqual(item.history.at(-1), { t: quote.time, v: quote.price });
	assert.equal(item.history.length, 2);
});

test("the cached history is not changed by ending it at the quote", async () => {
	const histories = createHistoryCache();
	await run(stub(), histories);
	assert.deepEqual(histories.get("stub:stock:AAPL"), history);
});

test("a rate limit names its source", async () => {
	const item = await run(stub({ quote: async () => { throw new RateLimitedError("slow", "Tiingo"); } }));
	assert.equal(item.status, "limited");
	assert.equal(item.source, "Tiingo");
});

test("the states worth a log line once: a rate limit and a missing key warn, a rejected key is an error", () => {
	assert.deepEqual(reportFor({ status: "limited", source: "Tiingo" }), { level: "warn", message: "Tiingo: rate limit reached. Prices that have not loaded yet wait for the limit to reset; loaded prices stay on screen." });
	assert.deepEqual(reportFor({ status: "limited" }), { level: "warn", message: "The price source: rate limit reached. Prices that have not loaded yet wait for the limit to reset; loaded prices stay on screen." });
	assert.deepEqual(reportFor({ status: "needs-key" }), { level: "warn", message: "Stocks need an API key: set tiingoKey or alphaVantageKey (see the README)." });
	assert.deepEqual(reportFor({ status: "rejected", source: "Tiingo" }), { level: "error", message: "Tiingo rejected the key. Check the key in the module's config." });
	assert.equal(reportFor({ status: "ok" }), null);
	assert.equal(reportFor({ status: "network" }), null);
});
