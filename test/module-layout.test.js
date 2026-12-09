const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createInstance, walk } = require("./module-harness.js");

/**
 * An instance that has received the given items.
 * @param {object} config Config over the defaults.
 * @param {object[]} items The answer's items.
 * @returns {object} The instance.
 */
function answered (config, items) {
	const m = createInstance(config);
	m.stopTimers();
	clearTimeout(m.waitTimer);
	m.socketNotificationReceived("MARKETS_DATA", { identifier: m.identifier, items });
	return m;
}

const symbols = [{ symbol: "AAPL", type: "stock" }, { symbol: "NVDA", type: "stock" }];

test("featured with no good symbol falls back to styled rows", () => {
	const m = answered({ layout: "featured", symbols }, symbols.map((s) => ({ ...s, status: "unknown" })));
	const root = m.getDom();
	assert.ok(root.classList.contains("rows"), root.className);
	assert.ok(!root.classList.contains("featured"), root.className);
	assert.equal(walk(root).filter((n) => n.className === "row problem").length, 2);
});

test("featured with a good symbol keeps the featured layout", () => {
	const quote = { symbol: "AAPL", type: "stock", price: 212.44, changePercent: 1.8, time: Date.now(), marketOpen: true };
	const m = answered({ layout: "featured", symbols }, [
		{ symbol: "AAPL", type: "stock", status: "ok", quote, history: [{ t: quote.time, v: quote.price }] },
		{ symbol: "NVDA", type: "stock", status: "unknown" }
	]);
	const root = m.getDom();
	assert.ok(root.classList.contains("featured"), root.className);
	assert.ok(!root.classList.contains("rows"), root.className);
});
