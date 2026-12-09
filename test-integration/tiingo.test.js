/**
 * Tiingo against the real service, with TIINGO_KEY. The suite spends at
 * most 12 requests of the key's 50 an hour.
 */

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { keyFrom, skipWithout, recordingFetch } = require("./env.js");
const { createTiingoProvider } = require("../providers/tiingo.js");
const { isMarketOpen, lastClose } = require("../lib/exchange-hours.js");
const { endHistoryAtQuote } = require("../lib/markets-core.js");

const skip = skipWithout("TIINGO_KEY");
const MAX_REQUESTS = 12;
const fetch = recordingFetch();
// Each test makes its own provider (its own budget and caches); the fetch,
// and so the count, is shared.
const provider = (key = keyFrom("TIINGO_KEY")) => createTiingoProvider({ key, fetch });

after(() => {
	// What Tiingo answered, for the record: paths and statuses only.
	for (const { path, status, summary } of fetch.seen) process.stdout.write(`Tiingo ${path} -> ${status}: ${summary}\n`);
	if (!skip) assert.ok(fetch.count <= MAX_REQUESTS, `the suite sent ${fetch.count} requests, more than ${MAX_REQUESTS}`);
});

/**
 * Checks a quote and its history for sanity.
 * @param {object} q The quote.
 * @param {{t: number, v: number}[]} h The history.
 * @param {string} symbol The symbol asked for.
 */
function checkQuote (q, h, symbol) {
	const now = Date.now();
	assert.equal(q.symbol, symbol);
	assert.equal(q.source, "tiingo");
	assert.ok(Number.isFinite(q.price) && q.price > 0, "the price is a positive number");
	assert.ok(Number.isFinite(q.previousClose) && q.previousClose > 0, "the previous close is a positive number");
	assert.ok(Number.isFinite(q.changePercent), "the change is finite");
	assert.ok(Math.abs(q.changePercent) < 25, "a day's change is below 25 %");
	assert.ok(q.time <= now, "the quote is not from the future");
	if (!isMarketOpen(now) && !q.endOfDay) assert.equal(q.time, lastClose(now), "while closed, the quote is dated at the last close");
	assert.ok(h.length >= 15 && h.length <= 25, `about 30 days of trading days (${h.length})`);
	assert.ok(h.every((p, i) => i === 0 || p.t > h[i - 1].t), "the history is oldest first");
	const last = h.at(-1);
	assert.ok(last.t <= q.time || q.endOfDay, "the history does not run past the quote");
	assert.ok(Math.abs(last.v - q.price) / q.price < 0.15, "the last close is near the quote");
	assert.ok(h.slice(-2).some((p) => Math.abs(p.v - q.previousClose) / q.previousClose < 0.01), "the previous close is one of the last two closes");
	assert.deepEqual(endHistoryAtQuote(h, q).at(-1), { t: q.time, v: q.price });
}

test("AAPL and a share class (BRK.B) in one batch, with their histories", { skip }, async () => {
	const p = provider();
	const before = fetch.count;
	const [aapl, brk] = await Promise.all([p.quote("AAPL", "stock"), p.quote("BRK.B", "stock")]);
	const iexRequests = fetch.seen.slice(before).filter((s) => s.path.startsWith("/iex")).length;
	assert.equal(iexRequests, 1, "both quotes came in one IEX request");
	const [ah, bh] = await Promise.all([p.history("AAPL", "stock"), p.history("BRK.B", "stock")]);
	checkQuote(aapl, ah, "AAPL");
	checkQuote(brk, bh, "BRK.B");
	assert.ok(!brk.endOfDay, "BRK.B was in the batch's answer, not from the end-of-day closes");
});

test("an unknown ticker is an unknown symbol", { skip }, async () => {
	await assert.rejects(provider().quote("ZZZQXV", "stock"), { name: "UnknownSymbolError", code: "UNKNOWN_SYMBOL" });
});

test("a wrong key is a rejected key", { skip }, async () => {
	// A made-up token of the right shape: never a real one.
	await assert.rejects(provider("0".repeat(40)).quote("AAPL", "stock"), { name: "KeyRejectedError", code: "KEY_REJECTED", source: "Tiingo" });
});
