const { test } = require("node:test");
const assert = require("node:assert/strict");
const { isMarketOpen, nextOpen, lastClose, marketState, closeOn, zonedTime, zonedParts } = require("../lib/exchange-hours.js");

const utc = (y, m, d, h, min = 0) => Date.UTC(y, m - 1, d, h, min);

test("winter: the session is 14:30 to 21:00 UTC (EST)", () => {
	assert.equal(isMarketOpen(utc(2026, 12, 9, 14, 29)), false);
	assert.equal(isMarketOpen(utc(2026, 12, 9, 14, 30)), true);
	assert.equal(isMarketOpen(utc(2026, 12, 9, 20, 59)), true);
	assert.equal(isMarketOpen(utc(2026, 12, 9, 21, 0)), false);
});

test("summer: the session is 13:30 to 20:00 UTC (EDT)", () => {
	assert.equal(isMarketOpen(utc(2026, 7, 15, 13, 29)), false);
	assert.equal(isMarketOpen(utc(2026, 7, 15, 13, 30)), true);
	assert.equal(isMarketOpen(utc(2026, 7, 15, 19, 59)), true);
	assert.equal(isMarketOpen(utc(2026, 7, 15, 20, 0)), false);
});

test("the market is closed at the weekend", () => {
	assert.equal(isMarketOpen(utc(2026, 12, 12, 16)), false);
	assert.equal(isMarketOpen(utc(2026, 12, 13, 16)), false);
});

test("the next opening is the same morning, the next day or Monday", () => {
	assert.equal(nextOpen(utc(2026, 12, 9, 12)), utc(2026, 12, 9, 14, 30));
	assert.equal(nextOpen(utc(2026, 12, 9, 22)), utc(2026, 12, 10, 14, 30));
	assert.equal(nextOpen(utc(2026, 12, 11, 22)), utc(2026, 12, 14, 14, 30));
	assert.equal(nextOpen(utc(2026, 12, 12, 10)), utc(2026, 12, 14, 14, 30));
	assert.equal(nextOpen(utc(2026, 7, 15, 21)), utc(2026, 7, 16, 13, 30));
});

test("the next opening over the change to summer time is in summer time", () => {
	// Clocks in New York go forward on Sunday 8 March 2026.
	assert.equal(nextOpen(utc(2026, 3, 6, 22)), utc(2026, 3, 9, 13, 30));
});

test("the last close is today's after 16:00 New York time, else the previous weekday's", () => {
	assert.equal(lastClose(utc(2026, 12, 9, 22)), utc(2026, 12, 9, 21));
	assert.equal(lastClose(utc(2026, 12, 9, 15)), utc(2026, 12, 8, 21));
	assert.equal(lastClose(utc(2026, 12, 14, 15)), utc(2026, 12, 11, 21));
	assert.equal(lastClose(utc(2026, 7, 15, 21)), utc(2026, 7, 15, 20));
});

test("market state gives the next opening only while closed", () => {
	assert.deepEqual(marketState(utc(2026, 12, 9, 15)), { marketOpen: true });
	assert.deepEqual(marketState(utc(2026, 12, 12, 15)), { marketOpen: false, nextOpen: utc(2026, 12, 14, 14, 30) });
});

test("the close on a trading day follows daylight saving time", () => {
	assert.equal(closeOn("2026-12-09"), utc(2026, 12, 9, 21));
	assert.equal(closeOn("2026-07-15"), utc(2026, 7, 15, 20));
	assert.equal(closeOn("2026-07-15T00:00:00.000Z"), utc(2026, 7, 15, 20));
	assert.ok(Number.isNaN(closeOn("nope")));
});

test("wall-clock times in other zones", () => {
	const date = { year: 2026, month: 12, day: 9 };
	assert.equal(zonedTime(date, 16, 0, "Europe/Berlin"), utc(2026, 12, 9, 15));
	assert.equal(zonedTime({ year: 2026, month: 7, day: 15 }, 16, 0, "Europe/Berlin"), utc(2026, 7, 15, 14));
	assert.deepEqual(zonedParts(utc(2026, 12, 9, 15), "America/New_York"), { year: 2026, month: 12, day: 9, hour: 10, minute: 0, second: 0, weekday: 3 });
});
