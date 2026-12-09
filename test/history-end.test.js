const { test } = require("node:test");
const assert = require("node:assert/strict");
const { endHistoryAtQuote } = require("../lib/markets-core.js");

const day = 86400000;
const monday = Date.UTC(2026, 11, 7, 21);
const history = [{ t: monday - day, v: 10 }, { t: monday, v: 11 }];

test("a quote of the same day replaces the last point", () => {
	const quote = { price: 12, time: monday + 60 * 60 * 1000 };
	assert.deepEqual(endHistoryAtQuote(history, quote), [{ t: monday - day, v: 10 }, { t: quote.time, v: 12 }]);
});

test("a quote of a later day is appended", () => {
	const quote = { price: 12, time: monday + day };
	assert.deepEqual(endHistoryAtQuote(history, quote), [...history, { t: quote.time, v: 12 }]);
});

test("a quote without a price or time leaves the history as it is", () => {
	assert.deepEqual(endHistoryAtQuote(history, { price: 12 }), history);
	assert.deepEqual(endHistoryAtQuote(history, { time: monday }), history);
	assert.deepEqual(endHistoryAtQuote(history, null), history);
});

test("an empty history becomes the quote alone", () => {
	assert.deepEqual(endHistoryAtQuote([], { price: 12, time: monday }), [{ t: monday, v: 12 }]);
	assert.deepEqual(endHistoryAtQuote(undefined, { price: 12, time: monday }), [{ t: monday, v: 12 }]);
});

test("the given history is not changed", () => {
	const copy = structuredClone(history);
	endHistoryAtQuote(history, { price: 12, time: monday });
	assert.deepEqual(history, copy);
});

// Stocks: the trading date in New York decides, not the UTC day.
const closeMon = Date.UTC(2026, 11, 7, 21);
const closeTue = Date.UTC(2026, 11, 8, 21);
const stockHistory = [{ t: closeMon, v: 10 }, { t: closeTue, v: 11 }];

test("a stock quote stamped 21:30 in New York replaces that day's close", () => {
	// Tuesday 8 December, 21:30 in New York: Wednesday in UTC.
	const quote = { type: "stock", price: 12, time: Date.UTC(2026, 11, 9, 2, 30) };
	assert.deepEqual(endHistoryAtQuote(stockHistory, quote), [{ t: closeMon, v: 10 }, { t: quote.time, v: 12 }]);
});

test("a stock quote of the next trading day in New York is appended", () => {
	const quote = { type: "stock", price: 12, time: Date.UTC(2026, 11, 9, 15) };
	assert.deepEqual(endHistoryAtQuote(stockHistory, quote), [...stockHistory, { t: quote.time, v: 12 }]);
});
