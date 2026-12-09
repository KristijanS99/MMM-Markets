const { test } = require("node:test");
const assert = require("node:assert/strict");
const { isStale } = require("../lib/markets-core.js");

const minute = 60 * 1000;
const hour = 60 * minute;
const day = 24 * hour;
const now = Date.UTC(2026, 11, 9, 14, 32);
const updateInterval = 5 * minute;

test("a fresh stock price during market hours is not stale", () => {
	assert.equal(isStale({ type: "stock", marketOpen: true, time: now - 4 * minute }, now, updateInterval), false);
});

test("a stock price older than three updates while the market is open is stale", () => {
	assert.equal(isStale({ type: "stock", marketOpen: true, time: now - 16 * minute }, now, updateInterval), true);
});

test("a short update interval still allows fifteen minutes", () => {
	assert.equal(isStale({ type: "stock", marketOpen: true, time: now - 14 * minute }, now, minute), false);
	assert.equal(isStale({ type: "stock", marketOpen: true, time: now - 16 * minute }, now, minute), true);
});

test("while the market is closed the last close is not stale over a weekend", () => {
	assert.equal(isStale({ type: "stock", marketOpen: false, time: now - 3 * day }, now, updateInterval), false);
	assert.equal(isStale({ type: "stock", marketOpen: false, time: now - 5 * day }, now, updateInterval), true);
});

test("daily reference rates are stale only after five days (Easter: Thursday's rate until Tuesday)", () => {
	assert.equal(isStale({ type: "currency", time: now - 3 * day }, now, updateInterval), false);
	assert.equal(isStale({ type: "currency", time: now - 5 * day + hour }, now, updateInterval), false);
	assert.equal(isStale({ type: "currency", time: now - 5 * day - hour }, now, updateInterval), true);
});

test("a quote without a time is stale", () => {
	assert.equal(isStale({ type: "stock", marketOpen: true }, now, updateInterval), true);
	assert.equal(isStale(null, now, updateInterval), true);
});

test("an end-of-day price is judged like a closed market's, even while open", () => {
	assert.equal(isStale({ type: "stock", marketOpen: true, endOfDay: true, time: now - 20 * hour }, now, updateInterval), false);
	assert.equal(isStale({ type: "stock", marketOpen: true, endOfDay: true, time: now - 5 * day }, now, updateInterval), true);
});
