const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createDemoProvider, DEMO_SYMBOLS } = require("../providers/demo.js");
const { createProviders } = require("../providers/index.js");
const { direction } = require("../lib/markets-core.js");

const now = Date.UTC(2026, 11, 9, 13, 32);
const clock = () => now;

const symbols = [
	...DEMO_SYMBOLS.map((s) => ({ symbol: s.symbol, type: s.type })),
	{ symbol: "TSLA", type: "stock" },
	{ symbol: "BRK.B", type: "stock" },
	{ symbol: "ZZZZ", type: "stock" },
	{ symbol: "GBP/JPY", type: "currency" },
	{ symbol: "USD/CHF", type: "currency" },
	{ symbol: "CZK/EUR", type: "currency" }
];

test("the demo is deterministic per symbol", async () => {
	const a = createDemoProvider({ now: clock });
	const b = createDemoProvider({ now: clock });
	for (const { symbol, type } of symbols) {
		assert.deepEqual(await a.quote(symbol, type), await b.quote(symbol, type), symbol);
		assert.deepEqual(await a.history(symbol, type), await b.history(symbol, type), symbol);
	}
});

test("different symbols get different numbers", async () => {
	const p = createDemoProvider({ now: clock });
	const prices = new Set();
	for (const { symbol, type } of symbols) prices.add((await p.quote(symbol, type)).price);
	assert.equal(prices.size, symbols.length);
});

test("every demo symbol's change has the same sign as its line", async () => {
	const p = createDemoProvider({ now: clock });
	for (const { symbol, type } of symbols) {
		const q = await p.quote(symbol, type);
		const h = await p.history(symbol, type);
		const first = h[0].v;
		const last = h.at(-1).v;
		const line = last > first ? "up" : last < first ? "down" : "flat";
		assert.equal(direction(q.changePercent), line, `${symbol}: ${q.changePercent}% but line ${first} -> ${last}`);
		const step = h.at(-1).v - h.at(-2).v;
		const lastStep = step > 0 ? "up" : step < 0 ? "down" : "flat";
		assert.equal(lastStep, line, `${symbol}: the last day moves the way the change says`);
	}
});

test("the line ends at the quoted price, and the change matches the previous close", async () => {
	const p = createDemoProvider({ now: clock });
	for (const { symbol, type } of symbols) {
		const q = await p.quote(symbol, type);
		const h = await p.history(symbol, type);
		assert.equal(h.at(-1).v, q.price, symbol);
		assert.equal(h.at(-2).v, q.previousClose, symbol);
		const pct = (q.price - q.previousClose) / q.previousClose * 100;
		assert.ok(Math.abs(pct - q.changePercent) < 0.05, `${symbol}: ${pct} vs ${q.changePercent}`);
	}
});

test("the prototype's sample symbols keep their numbers", async () => {
	const p = createDemoProvider({ now: clock });
	const nvda = await p.quote("NVDA", "stock");
	assert.equal(nvda.price, 138.07);
	assert.equal(nvda.changePercent, -2.3);
	const h = await p.history("NVDA", "stock");
	assert.ok(h.at(-1).v < h[0].v, "NVDA is down, so its line ends lower");
	assert.equal((await p.quote("SAP", "stock")).changePercent, 0);
});

test("a history covers thirty days of daily points, all positive", async () => {
	const p = createDemoProvider({ now: clock });
	const h = await p.history("AAPL", "stock");
	assert.equal(h.length, 31);
	assert.equal(h.at(-1).t - h[0].t, 30 * 86400000);
	assert.ok(h.every((pt) => pt.v > 0));
});

test("unknown and malformed symbols are refused as unknown", async () => {
	const p = createDemoProvider({ now: clock });
	for (const [symbol, type] of [["UNKNOWN", "stock"], ["UNKNOWN", "currency"], ["EURUSD", "currency"], ["NOT A SYMBOL", "stock"], ["", "stock"]]) {
		await assert.rejects(p.quote(symbol, type), { code: "UNKNOWN_SYMBOL" }, symbol);
		await assert.rejects(p.history(symbol, type), { code: "UNKNOWN_SYMBOL" }, symbol);
	}
});

test("live: stocks are traded now", async () => {
	const q = await createDemoProvider({ now: clock }).quote("AAPL", "stock");
	assert.equal(q.marketOpen, true);
	assert.equal(q.time, now);
});

test("closed: stocks show the last close and the next open", async () => {
	const q = await createDemoProvider({ state: "closed", now: clock }).quote("AAPL", "stock");
	assert.equal(q.marketOpen, false);
	assert.ok(q.time < now);
	assert.ok(q.nextOpen > now);
});

test("stale: stock prices are two hours old while the market is open", async () => {
	const q = await createDemoProvider({ state: "stale", now: clock }).quote("AAPL", "stock");
	assert.equal(q.marketOpen, true);
	assert.equal(q.time, now - 2 * 3600000);
});

test("offline: every call fails as a network error", async () => {
	const p = createDemoProvider({ state: "offline", now: clock });
	await assert.rejects(p.quote("AAPL", "stock"), { code: "NETWORK" });
	await assert.rejects(p.history("AAPL", "stock"), { code: "NETWORK" });
});

test("connection-lost: the first answer comes, later ones fail", async () => {
	const p = createDemoProvider({ state: "connection-lost", now: clock });
	assert.equal((await p.quote("AAPL", "stock")).symbol, "AAPL");
	await assert.rejects(p.quote("AAPL", "stock"), { code: "NETWORK" });
});

test("loading: the answer never comes", async () => {
	const p = createDemoProvider({ state: "loading", now: clock });
	const result = await Promise.race([p.quote("AAPL", "stock").then(() => "answered"), new Promise((r) => setTimeout(() => r("waiting"), 50))]);
	assert.equal(result, "waiting");
});

test("providers are chosen per symbol type", () => {
	const providers = createProviders({ provider: "demo" });
	assert.equal(providers.forType("stock").name, "demo");
	assert.equal(providers.forType("currency").name, "demo");
	assert.throws(() => providers.forType("bond"), /type/);
	assert.throws(() => createProviders({ provider: "nope" }), /provider/);
});
