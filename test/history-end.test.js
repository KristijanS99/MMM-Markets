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
