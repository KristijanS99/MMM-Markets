const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createProviders, chooseProviders, hashKey } = require("../providers/index.js");
const { fakeFetch } = require("./fake-fetch.js");

test("defaults: ECB rates for currencies, stocks need a key", () => {
	assert.deepEqual(chooseProviders({}), { stock: "none", currency: "frankfurter" });
});

test("a Tiingo key chooses Tiingo, else an Alpha Vantage key chooses Alpha Vantage", () => {
	assert.equal(chooseProviders({ tiingoKey: "t" }).stock, "tiingo");
	assert.equal(chooseProviders({ alphaVantageKey: "a" }).stock, "alphavantage");
	assert.equal(chooseProviders({ tiingoKey: "t", alphaVantageKey: "a" }).stock, "tiingo");
	assert.equal(chooseProviders({ tiingoKey: "  " }).stock, "none");
});

test("stockProvider picks among the keys; a chosen source without its key needs one", () => {
	assert.equal(chooseProviders({ stockProvider: "alphavantage", tiingoKey: "t", alphaVantageKey: "a" }).stock, "alphavantage");
	assert.equal(chooseProviders({ stockProvider: "tiingo", alphaVantageKey: "a" }).stock, "none");
	assert.equal(chooseProviders({ stockProvider: "demo" }).stock, "demo");
	assert.equal(chooseProviders({ currencyProvider: "demo" }).currency, "demo");
});

test("provider: \"demo\" forces the demo for everything", () => {
	assert.deepEqual(chooseProviders({ provider: "demo", tiingoKey: "t" }), { stock: "demo", currency: "demo" });
});

test("unknown names are config errors", () => {
	assert.throws(() => chooseProviders({ provider: "nope" }), /Unknown provider "nope"/);
	assert.throws(() => chooseProviders({ stockProvider: "yahoo" }), /Unknown stockProvider/);
	assert.throws(() => chooseProviders({ currencyProvider: "oanda" }), /Unknown currencyProvider/);
});

test("without a key every stock needs one", async () => {
	const providers = createProviders({});
	await assert.rejects(providers.forType("stock").quote("AAPL", "stock"), { code: "NEEDS_KEY" });
	await assert.rejects(providers.forType("stock").history("AAPL", "stock"), { code: "NEEDS_KEY" });
	assert.equal(providers.forType("currency").name, "frankfurter");
});

test("instances are kept by name and a hash of the key, never the key", () => {
	const registry = new Map();
	const fetch = fakeFetch(() => ({ status: 200, body: [] }));
	const a = createProviders({ tiingoKey: "secret-one" }, { registry, fetch });
	const b = createProviders({ tiingoKey: "secret-one" }, { registry, fetch });
	const c = createProviders({ tiingoKey: "secret-two" }, { registry, fetch });
	assert.equal(a.forType("stock"), b.forType("stock"));
	assert.notEqual(a.forType("stock"), c.forType("stock"));
	assert.equal(a.idFor("stock"), `tiingo:${hashKey("secret-one")}`);
	for (const id of registry.keys()) assert.ok(!id.includes("secret"), id);
	assert.match(hashKey("secret-one"), /^[0-9a-f]{16}$/);
});

test("providers answer through the injected fetch", async () => {
	const fetch = fakeFetch(() => ({ status: 200, body: [{ date: "2026-12-08", base: "EUR", quote: "USD", rate: 1.1 }] }));
	const providers = createProviders({}, { fetch, now: () => Date.UTC(2026, 11, 9) });
	const q = await providers.forType("currency").quote("EUR/USD", "currency");
	assert.equal(q.price, 1.1);
	assert.equal(fetch.calls.length, 1);
});
