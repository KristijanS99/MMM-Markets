const { test } = require("node:test");
const assert = require("node:assert/strict");
const { sparkline } = require("../lib/markets-core.js");

/**
 * Reads the points of an SVG path made of M and L commands.
 * @param {string} d The path data.
 * @returns {number[][]} The [x, y] points.
 */
function points (d) {
	return [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

test("a rising series ends higher on screen (smaller y) than it starts", () => {
	const s = sparkline([1, 2, 3, 4, 5], 100, 26);
	const p = points(s.line);
	assert.equal(p.length, 5);
	assert.equal(p[0][0], 0);
	assert.equal(p[4][0], 100);
	assert.ok(p[4][1] < p[0][1]);
	assert.equal(p[0][1], 24, "lowest value sits on the bottom padding");
	assert.equal(p[4][1], 2, "highest value sits on the top padding");
});

test("a falling series ends lower on screen (larger y) than it starts", () => {
	const p = points(sparkline([5, 4, 3, 1], 100, 26).line);
	assert.ok(p.at(-1)[1] > p[0][1]);
});

test("a flat series is a horizontal line through the middle", () => {
	const p = points(sparkline([7, 7, 7], 100, 26).line);
	assert.deepEqual(p.map((q) => q[1]), [13, 13, 13]);
});

test("a single point draws a flat line across the whole width", () => {
	const p = points(sparkline([42], 100, 26).line);
	assert.deepEqual(p, [[0, 13], [100, 13]]);
});

test("an empty or missing series draws nothing", () => {
	assert.equal(sparkline([], 100, 26), null);
	assert.equal(sparkline(undefined, 100, 26), null);
});

test("non-finite values are skipped", () => {
	const p = points(sparkline([1, Number.NaN, 3], 100, 26).line);
	assert.equal(p.length, 2);
});

test("the area closes along the bottom edge", () => {
	const s = sparkline([1, 3, 2], 100, 26);
	assert.ok(s.area.startsWith(s.line));
	assert.ok(s.area.endsWith("L100 26L0 26Z"));
});

test("the last point is reported for an end marker", () => {
	const s = sparkline([1, 3], 100, 26);
	assert.deepEqual(s.last, [100, 2]);
});
