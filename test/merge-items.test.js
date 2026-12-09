const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mergeItems } = require("../lib/markets-core.js");

const good = { symbol: "AAPL", type: "stock", status: "ok", quote: { price: 212.44, time: 1 }, history: [{ t: 1, v: 212.44 }] };
const key = "stock:AAPL";

test("a good answer replaces the previous item", () => {
	const fresh = { ...good, quote: { price: 213, time: 2 } };
	const merged = mergeItems(new Map([[key, good]]), [fresh]);
	assert.equal(merged.get(key), fresh);
});

test("a good item stays through every failure except an unknown symbol", () => {
	for (const status of ["network", "limited", "error"]) {
		const merged = mergeItems(new Map([[key, good]]), [{ symbol: "AAPL", type: "stock", status }]);
		assert.equal(merged.get(key), good, status);
	}
});

test("an unknown symbol replaces even a good item", () => {
	const unknown = { symbol: "AAPL", type: "stock", status: "unknown" };
	assert.equal(mergeItems(new Map([[key, good]]), [unknown]).get(key), unknown);
});

test("a failure replaces an item that was not good", () => {
	const previous = { symbol: "AAPL", type: "stock", status: "network" };
	const limited = { symbol: "AAPL", type: "stock", status: "limited" };
	assert.equal(mergeItems(new Map([[key, previous]]), [limited]).get(key), limited);
	assert.equal(mergeItems(new Map(), [limited]).get(key), limited);
});

test("a good quote without a history keeps the previous history", () => {
	const fresh = { symbol: "AAPL", type: "stock", status: "ok", quote: { price: 213, time: 2 }, history: [] };
	const merged = mergeItems(new Map([[key, good]]), [fresh]).get(key);
	assert.equal(merged.quote, fresh.quote);
	assert.deepEqual(merged.history, [{ t: 2, v: 213 }]);
});

test("merging does not change the previous map", () => {
	const previous = new Map([[key, good]]);
	const other = { symbol: "NVDA", type: "stock", status: "ok", quote: { price: 1, time: 1 }, history: [] };
	const merged = mergeItems(previous, [other]);
	assert.equal(previous.size, 1);
	assert.equal(merged.size, 2);
});

test("a missing or rejected key replaces even a good item", () => {
	for (const status of ["needs-key", "rejected"]) {
		const item = { symbol: "AAPL", type: "stock", status };
		assert.equal(mergeItems(new Map([[key, good]]), [item]).get(key), item, status);
	}
});
