const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../lib/markets-core.js");

test("direction follows the sign of the change", () => {
	assert.equal(core.direction(1.8), "up");
	assert.equal(core.direction(-2.3), "down");
	assert.equal(core.direction(0), "flat");
	assert.equal(core.direction(Number.NaN), "flat");
});

test("a change smaller than what is shown counts as flat", () => {
	assert.equal(core.direction(0.04), "flat");
	assert.equal(core.direction(-0.04), "flat");
	assert.equal(core.direction(0.05), "up");
});

test("percent changes carry a sign and one decimal", () => {
	assert.equal(core.formatPercent(1.8), "+1.8%");
	assert.equal(core.formatPercent(-2.345), "−2.3%");
	assert.equal(core.formatPercent(0), "0.0%");
	assert.equal(core.formatPercent(-0.01), "0.0%");
	assert.equal(core.formatPercent(undefined), "–");
});

test("prices under 1000 show two decimals", () => {
	assert.equal(core.formatPrice(212.44, { locale: "en-GB" }), "212.44");
	assert.equal(core.formatPrice(447.9, { locale: "en-GB" }), "447.90");
	assert.equal(core.formatPrice(25.31, { locale: "en-GB", type: "currency" }), "25.31");
});

test("prices from 1000 are grouped without decimals", () => {
	assert.equal(core.formatPrice(58210.4, { locale: "en-GB" }), "58,210");
	assert.equal(core.formatPrice(58210.4, { locale: "de-DE" }), "58.210");
});

test("small exchange rates keep four decimals", () => {
	assert.equal(core.formatPrice(1.08423, { locale: "en-GB", type: "currency" }), "1.0842");
});

test("a missing price shows a dash", () => {
	assert.equal(core.formatPrice(null, { locale: "en-GB" }), "–");
	assert.equal(core.formatPrice(Number.NaN, { locale: "en-GB" }), "–");
});

test("times follow the clock format", () => {
	const t = Date.UTC(2026, 11, 9, 14, 32);
	assert.equal(core.formatTime(t, { locale: "en-GB", hour12: false, timeZone: "UTC" }), "14:32");
	assert.equal(core.formatTime(t, { locale: "en-GB", hour12: true, timeZone: "UTC" }).replace(/\s/g, " "), "2:32 pm");
});

test("days and weekdays are short", () => {
	const t = Date.UTC(2026, 10, 9, 12);
	assert.equal(core.formatDay(t, { locale: "en-GB", timeZone: "UTC" }), "9 Nov");
	const mon = Date.UTC(2026, 11, 14, 15, 30);
	assert.equal(core.formatWeekdayTime(mon, { locale: "en-GB", hour12: false, timeZone: "UTC" }), "Mon 15:30");
});

test("the axis takes the first, middle and last day of a history", () => {
	const day = 86400000;
	const start = Date.UTC(2026, 10, 9, 12);
	const history = Array.from({ length: 31 }, (_, i) => ({ t: start + i * day, v: i }));
	assert.deepEqual(core.axisLabels(history, { locale: "en-GB", timeZone: "UTC" }), ["9 Nov", "24 Nov", "9 Dec"]);
	assert.deepEqual(core.axisLabels([], { locale: "en-GB", timeZone: "UTC" }), []);
});

test("the span of a history is counted in whole days", () => {
	const day = 86400000;
	assert.equal(core.spanDays([{ t: 0, v: 1 }, { t: 30 * day, v: 2 }]), 30);
	assert.equal(core.spanDays([{ t: 0, v: 1 }]), 0);
	assert.equal(core.spanDays([]), 0);
});

test("prices under 1 keep up to four significant digits", () => {
	assert.equal(core.formatPrice(0.0123, { locale: "en-GB" }), "0.0123");
	assert.equal(core.formatPrice(0.0123, { locale: "en-GB", type: "currency" }), "0.0123");
	assert.equal(core.formatPrice(0.000123456, { locale: "en-GB" }), "0.0001235");
	assert.equal(core.formatPrice(-0.0123, { locale: "en-GB" }), "-0.0123");
	assert.equal(core.formatPrice(0.5, { locale: "en-GB" }), "0.50");
	assert.equal(core.formatPrice(0.5432, { locale: "en-GB", type: "currency" }), "0.5432");
	assert.equal(core.formatPrice(0, { locale: "en-GB" }), "0.00");
});

test("exchange rates and stock prices from 1 are unchanged", () => {
	assert.equal(core.formatPrice(1.0842, { locale: "en-GB", type: "currency" }), "1.0842");
	assert.equal(core.formatPrice(212.44, { locale: "en-GB", type: "stock" }), "212.44");
	assert.equal(core.formatPrice(1.5, { locale: "en-GB", type: "stock" }), "1.50");
});
