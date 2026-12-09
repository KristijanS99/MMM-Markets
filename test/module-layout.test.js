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

const en = require("../translations/en.json");
const translate = (key, vars = {}) => en[key].replace(/\{(\w+)\}/g, (_, name) => vars[name]);
const textOf = (n) => (n.children && n.children.length ? n.children.map(textOf).join("") : n.textContent);
const footText = (root) => walk(root).find((n) => n.className === "foot").children.map(textOf);

test("a stock without a key says it needs one", () => {
	const m = answered({ symbols }, symbols.map((s) => ({ ...s, status: "needs-key" })));
	m.translate = translate;
	const names = walk(m.getDom()).filter((n) => n.className === "name dimmed").map((n) => n.textContent);
	assert.deepEqual(names, ["Needs an API key", "Needs an API key"]);
});

test("a rejected key names its source", () => {
	const m = answered({ symbols: [symbols[0]] }, [{ ...symbols[0], status: "rejected", source: "Tiingo" }]);
	m.translate = translate;
	const names = walk(m.getDom()).filter((n) => n.className === "name dimmed").map((n) => n.textContent);
	assert.deepEqual(names, ["Tiingo rejected the key"]);
});

test("a rate-limited stock that never loaded says so", () => {
	const m = answered({ symbols: [symbols[0]] }, [{ ...symbols[0], status: "limited", source: "Tiingo" }]);
	m.translate = translate;
	const names = walk(m.getDom()).filter((n) => n.className === "name dimmed").map((n) => n.textContent);
	assert.deepEqual(names, ["Rate limit reached"]);
});

test("the footer credits Tiingo and the ECB on one line", () => {
	const time = Date.now();
	const both = [{ symbol: "AAPL", type: "stock" }, { symbol: "EUR/USD", type: "currency" }];
	const m = answered({ symbols: both }, [
		{ symbol: "AAPL", type: "stock", status: "ok", quote: { symbol: "AAPL", type: "stock", price: 200, changePercent: 1, time, marketOpen: true, source: "tiingo" }, history: [] },
		{ symbol: "EUR/USD", type: "currency", status: "ok", quote: { symbol: "EUR/USD", type: "currency", price: 1.1, changePercent: 0.1, time, marketOpen: false, source: "ecb" }, history: [] }
	]);
	m.translate = translate;
	const [left, right] = footText(m.getDom());
	assert.equal(left, "Market open");
	assert.match(right, /^Data: Tiingo, ECB · Updated \d\d:\d\d$/);
});

test("a footer with no priced symbol says no market state", () => {
	const m = answered({ symbols: [{ symbol: "EUR/XXX", type: "currency" }] }, [{ symbol: "EUR/XXX", type: "currency", status: "unknown" }]);
	m.translate = translate;
	const [left, right] = footText(m.getDom());
	assert.equal(left, "");
	assert.match(right, /^Updated/);
});

test("the request carries the provider options", () => {
	const m = createInstance({ tiingoKey: "k", stockProvider: "tiingo" });
	m.stopTimers();
	clearTimeout(m.waitTimer);
	const { payload } = m.sent[0];
	assert.equal(payload.tiingoKey, "k");
	assert.equal(payload.stockProvider, "tiingo");
	assert.equal(payload.currencyProvider, "frankfurter");
	assert.equal(payload.provider, "");
});
