const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHistoryCache } = require("../lib/history-cache.js");

const hour = 60 * 60 * 1000;

/**
 * A clock the test moves by hand.
 * @returns {{now: () => number, advance: (ms: number) => void}} The clock.
 */
function fakeClock () {
	let t = 1_000_000;
	return { now: () => t, advance: (ms) => { t += ms; } };
}

test("the cache keeps a history for about a day by default", async () => {
	const clock = fakeClock();
	const cache = createHistoryCache({ now: clock.now });
	let loads = 0;
	const load = async () => { loads += 1; return [loads]; };

	assert.deepEqual(await cache.getOrLoad("demo:stock:AAPL", load), [1]);
	clock.advance(23 * hour);
	assert.deepEqual(await cache.getOrLoad("demo:stock:AAPL", load), [1]);
	assert.equal(loads, 1);
	clock.advance(2 * hour);
	assert.deepEqual(await cache.getOrLoad("demo:stock:AAPL", load), [2]);
	assert.equal(loads, 2);
});

test("keys are cached separately", async () => {
	const cache = createHistoryCache({ now: fakeClock().now });
	await cache.getOrLoad("a", async () => "A");
	assert.equal(await cache.getOrLoad("b", async () => "B"), "B");
	assert.equal(cache.get("a"), "A");
});

test("a custom lifetime is honoured", () => {
	const clock = fakeClock();
	const cache = createHistoryCache({ ttlMs: hour, now: clock.now });
	cache.set("k", "v");
	clock.advance(hour - 1);
	assert.equal(cache.get("k"), "v");
	clock.advance(1);
	assert.equal(cache.get("k"), undefined);
});

test("a failed load is not cached", async () => {
	const cache = createHistoryCache({ now: fakeClock().now });
	await assert.rejects(cache.getOrLoad("k", async () => { throw new Error("down"); }), /down/);
	assert.equal(await cache.getOrLoad("k", async () => "ok"), "ok");
});

test("when a reload fails the expired history is still given", async () => {
	const clock = fakeClock();
	const cache = createHistoryCache({ ttlMs: hour, now: clock.now });
	await cache.getOrLoad("k", async () => "old");
	clock.advance(2 * hour);
	assert.equal(await cache.getOrLoad("k", async () => { throw new Error("down"); }), "old");
	assert.equal(await cache.getOrLoad("k", async () => "new"), "new");
});
