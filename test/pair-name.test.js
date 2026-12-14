const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../lib/markets-core.js");
const { createInstance, walk } = require("./module-harness.js");

test("a currency pair is named after both currencies", () => {
	assert.equal(core.pairName("EUR/USD", "en-GB"), "Euro · US Dollar");
	assert.equal(core.pairName("EUR/CZK", "en"), "Euro · Czech Koruna");
	assert.equal(core.pairName("eur/usd", "en"), "Euro · US Dollar");
});

test("the names follow the mirror's language", () => {
	assert.equal(core.pairName("EUR/USD", "de"), "Euro · US-Dollar");
});

test("an unknown or malformed pair has no name", () => {
	assert.equal(core.pairName("EUR/XYZ", "en"), "");
	assert.equal(core.pairName("EURUSD", "en"), "");
	assert.equal(core.pairName("EUR/US", "en"), "");
	assert.equal(core.pairName("", "en"), "");
	assert.equal(core.pairName(undefined, "en"), "");
});

test("an unusable locale falls back to English", () => {
	assert.equal(core.pairName("EUR/USD", "not a locale!"), "Euro · US Dollar");
	assert.equal(core.pairName("EUR/USD", undefined), "Euro · US Dollar");
});

/**
 * The names under the symbols, after an answer for the given symbols.
 * @param {object[]} symbols The configured symbols.
 * @returns {string[]} The names shown.
 */
function shownNames (symbols) {
	const m = createInstance({ symbols });
	m.stopTimers();
	clearTimeout(m.waitTimer);
	const time = Date.now();
	m.socketNotificationReceived("MARKETS_DATA", {
		identifier: m.identifier,
		items: symbols.map(({ symbol, type }) => ({ symbol, type, status: "ok", quote: { symbol, type, price: 1.08, changePercent: 0.1, time }, history: [{ t: time, v: 1.08 }] }))
	});
	return walk(m.getDom()).filter((n) => n.className === "mkt-name dimmed").map((n) => n.textContent);
}

test("a currency row without a name shows the currencies' names", () => {
	assert.deepEqual(shownNames([{ symbol: "EUR/USD", type: "currency" }]), ["Euro · US Dollar"]);
});

test("a configured name still wins", () => {
	assert.deepEqual(shownNames([{ symbol: "EUR/USD", type: "currency", name: "Euro in dollars" }]), ["Euro in dollars"]);
});

test("a stock without a name still shows none", () => {
	assert.deepEqual(shownNames([{ symbol: "AAPL", type: "stock" }]), []);
});
