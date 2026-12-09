/**
 * Alpha Vantage against the real service, with ALPHAVANTAGE_KEY. The free
 * plan allows 25 requests a day: the suite asks for ONE symbol, one request.
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { keyFrom, skipWithout, recordingFetch } = require("./env.js");
const { createAlphaVantageProvider } = require("../providers/alphavantage.js");

const DAY = 24 * 60 * 60 * 1000;
const skip = skipWithout("ALPHAVANTAGE_KEY");

test("IBM: the latest close and about 30 days of history, in one request", { skip }, async () => {
	const fetch = recordingFetch();
	const p = createAlphaVantageProvider({ key: keyFrom("ALPHAVANTAGE_KEY"), fetch });
	const q = await p.quote("IBM", "stock");
	const h = await p.history("IBM", "stock");
	assert.equal(fetch.count, 1, "quote and history share one request");
	assert.equal(q.symbol, "IBM");
	assert.equal(q.source, "alphavantage");
	assert.equal(q.endOfDay, true);
	assert.ok(Number.isFinite(q.price) && q.price > 0, "the price is a positive number");
	assert.ok(Number.isFinite(q.changePercent), "the change is finite");
	assert.ok(q.time <= Date.now(), "the close is not from the future");
	assert.ok(Date.now() - q.time < 7 * DAY, "the close is less than a week old");
	assert.ok(h.length >= 15 && h.length <= 25, `about 30 days of trading days (${h.length})`);
	assert.deepEqual(h.at(-1), { t: q.time, v: q.price }, "the history ends at the quote");
});
