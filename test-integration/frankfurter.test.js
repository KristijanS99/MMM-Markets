const { test } = require("node:test");
const assert = require("node:assert/strict");
require("./env.js");
const { createFrankfurterProvider } = require("../providers/frankfurter.js");
const { endHistoryAtQuote } = require("../lib/markets-core.js");

const DAY = 24 * 60 * 60 * 1000;
const provider = createFrankfurterProvider();

for (const symbol of ["EUR/USD", "USD/CZK"]) {
	test(`${symbol}: a recent reference rate and about 30 days of history`, async () => {
		const q = await provider.quote(symbol, "currency");
		const h = await provider.history(symbol, "currency");
		assert.equal(q.symbol, symbol);
		assert.equal(q.type, "currency");
		assert.equal(q.source, "ecb");
		assert.ok(Number.isFinite(q.price) && q.price > 0, "the rate is a positive number");
		assert.ok(Number.isFinite(q.changePercent), "the change is finite");
		assert.ok(Math.abs(q.changePercent) < 10, "a day's change is below 10 %");
		assert.ok(q.time <= Date.now(), "the rate is not from the future");
		assert.ok(Date.now() - q.time < 7 * DAY, "the rate is less than a week old");
		assert.ok(h.length >= 15 && h.length <= 25, `about 30 days of working days (${h.length})`);
		assert.ok(h.every((p, i) => i === 0 || p.t > h[i - 1].t), "the history is oldest first");
		assert.deepEqual(endHistoryAtQuote(h, q).at(-1), { t: q.time, v: q.price });
		assert.equal(h.at(-1).v, q.price, "the history ends at the quote");
	});
}

test("an unknown currency is an unknown symbol", async () => {
	await assert.rejects(provider.quote("EUR/ABC", "currency"), { name: "UnknownSymbolError", code: "UNKNOWN_SYMBOL" });
});
