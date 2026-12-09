const { test } = require("node:test");
const assert = require("node:assert/strict");
const { footerParts } = require("../lib/markets-core.js");

const t = Date.UTC(2026, 11, 9, 15);
const tiingo = { type: "stock", source: "tiingo", marketOpen: true, time: t };
const av = { type: "stock", source: "alphavantage", marketOpen: true, endOfDay: true, time: t - 18 * 3600 * 1000 };
const ecb = { type: "currency", source: "ecb", marketOpen: false, time: t };
const demoStock = { type: "stock", source: "demo", marketOpen: true, time: t };
const demoRate = { type: "currency", source: "demo", marketOpen: true, time: t };

test("stocks from Tiingo: market state, and the credit", () => {
	assert.deepEqual(footerParts([tiingo]), { left: { key: "MARKET_OPEN" }, demo: false, credit: { key: "DATA", sources: "Tiingo" }, time: { key: "UPDATED" } });
});

test("stocks and ECB rates are credited together", () => {
	assert.deepEqual(footerParts([tiingo, ecb]).credit, { key: "DATA", sources: "Tiingo, ECB" });
	assert.deepEqual(footerParts([av, ecb]).credit, { key: "DATA", sources: "Alpha Vantage, ECB" });
});

test("currencies only: \"Reference rates · ECB\", no second credit", () => {
	const parts = footerParts([ecb]);
	assert.deepEqual(parts.left, { key: "EXCHANGE_RATES_ECB" });
	assert.equal(parts.credit, null);
});

test("demo stocks with ECB rates credit the ECB alone", () => {
	const parts = footerParts([demoStock, ecb]);
	assert.deepEqual(parts.credit, { key: "RATES", sources: "ECB" });
	assert.equal(parts.demo, true);
});

test("the demo's rates are plain reference rates, labelled demo", () => {
	const parts = footerParts([demoRate]);
	assert.deepEqual(parts.left, { key: "EXCHANGE_RATES" });
	assert.equal(parts.credit, null);
	assert.equal(parts.demo, true);
});

test("a list with no priced symbol does not read \"Reference rates\"", () => {
	const parts = footerParts([]);
	assert.equal(parts.left, null);
	assert.equal(parts.credit, null);
	assert.deepEqual(parts.time, { key: "UPDATED" });
});

test("a closed market says when it opens and when the last price is from", () => {
	const closed = { ...tiingo, marketOpen: false, nextOpen: t + 3600 * 1000 };
	const parts = footerParts([closed, ecb]);
	assert.deepEqual(parts.left, { key: "MARKET_CLOSED_OPENS", when: t + 3600 * 1000 });
	assert.deepEqual(parts.time, { key: "LAST_PRICE", when: t });
	assert.deepEqual(parts.credit, { key: "DATA", sources: "Tiingo, ECB" });
});

test("end-of-day prices say when they are from while the market is open", () => {
	const parts = footerParts([av]);
	assert.deepEqual(parts.left, { key: "MARKET_OPEN" });
	assert.deepEqual(parts.time, { key: "LAST_PRICE", when: av.time });
});

test("a lost connection keeps the credit", () => {
	const parts = footerParts([ecb], { networkError: true });
	assert.deepEqual(parts.left, { key: "CONNECTION_LOST" });
	assert.deepEqual(parts.credit, { key: "RATES", sources: "ECB" });
});

test("the config's demo shows \"Demo data\" even before a price", () => {
	assert.equal(footerParts([], { demo: true }).demo, true);
});
