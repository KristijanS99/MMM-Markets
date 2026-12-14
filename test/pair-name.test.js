const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../lib/markets-core.js");
const { createInstance, walk } = require("./module-harness.js");

test("a currency pair is named after both currencies", () => {
	assert.equal(core.pairName("EUR/USD", "en-GB"), "Euro / US Dollar");
	assert.equal(core.pairName("EUR/CZK", "en"), "Euro / Czech Koruna");
	assert.equal(core.pairName("eur/usd", "en"), "Euro / US Dollar");
	assert.equal(core.pairName("XAU/USD", "en"), "Gold / US Dollar");
});

test("the names follow the mirror's language", () => {
	assert.equal(core.pairName("EUR/USD", "de"), "Euro / US-Dollar");
	assert.equal(core.pairName("EUR/USD", "cs"), "euro / americký dolar");
});

test("a locale written with an underscore still counts", () => {
	assert.equal(core.pairName("EUR/USD", "de_DE"), "Euro / US-Dollar");
});

test("a currency the language has no name for is named in English", () => {
	// CLDR has no Macedonian name for gold.
	assert.equal(core.pairName("XAU/USD", "mk").split(" / ")[0], "Gold");
});

test("an unknown, placeholder or malformed pair has no name", () => {
	assert.equal(core.pairName("EUR/XYZ", "en"), "");
	assert.equal(core.pairName("XXX/USD", "en"), "");
	assert.equal(core.pairName("XTS/USD", "en"), "");
	assert.equal(core.pairName("EURUSD", "en"), "");
	assert.equal(core.pairName("EUR/US", "en"), "");
	assert.equal(core.pairName("", "en"), "");
	assert.equal(core.pairName(undefined, "en"), "");
});

test("an unusable locale falls back to English", () => {
	assert.equal(core.pairName("EUR/USD", "not a locale!"), "Euro / US Dollar");
	assert.equal(core.pairName("EUR/USD", undefined), "Euro / US Dollar");
	// Well-formed, but no language Intl knows: English, not the system's language.
	assert.equal(core.pairName("EUR/USD", "xx"), "Euro / US Dollar");
});

const time = Date.now();
const okItem = ({ symbol, type }, name) => ({ symbol, type, status: "ok", quote: { symbol, type, name, price: 1.08, changePercent: 0.1, time }, history: [{ t: time - 86400000, v: 1.07 }, { t: time, v: 1.08 }] });

/**
 * The names under the symbols, after an answer for the given symbols.
 * @param {object[]} symbols The configured symbols.
 * @param {object} [options] `layout`, `mmConfig` (MagicMirror²'s config) and `providerName`.
 * @returns {string[]} The names shown.
 */
function shownNames (symbols, { layout = "rows", mmConfig, providerName } = {}) {
	const m = createInstance({ symbols, layout }, mmConfig);
	m.stopTimers();
	clearTimeout(m.waitTimer);
	m.translate = (key, vars) => (key === "DAYS" ? `${vars.days} days` : key);
	m.socketNotificationReceived("MARKETS_DATA", { identifier: m.identifier, items: symbols.map((s) => okItem(s, providerName)) });
	return walk(m.getDom()).filter((n) => n.className === "mkt-name dimmed").map((n) => n.textContent);
}

const eurUsd = { symbol: "EUR/USD", type: "currency" };

test("a currency row without a name shows the currencies' names", () => {
	assert.deepEqual(shownNames([eurUsd]), ["Euro / US Dollar"]);
});

test("the names use MagicMirror²'s language, not its locale", () => {
	// The sample config keeps locale "en-US" when only the language is changed.
	assert.deepEqual(shownNames([eurUsd], { mmConfig: { language: "de", locale: "en-US" } }), ["Euro / US-Dollar"]);
});

test("a configured name wins, then the provider's", () => {
	assert.deepEqual(shownNames([{ ...eurUsd, name: "Euro in dollars" }], { providerName: "From the provider" }), ["Euro in dollars"]);
	assert.deepEqual(shownNames([eurUsd], { providerName: "From the provider" }), ["From the provider"]);
});

test("the featured layout keeps the pair's name apart from the period", () => {
	assert.deepEqual(shownNames([eurUsd], { layout: "featured" })[0], "Euro / US Dollar · 1 days");
});

test("a stock without a name still shows none", () => {
	assert.deepEqual(shownNames([{ symbol: "AAPL", type: "stock" }]), []);
});
