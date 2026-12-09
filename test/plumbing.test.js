const { test } = require("node:test");
const assert = require("node:assert/strict");
const { getJson, errorForStatus, unreadable } = require("../providers/http.js");
const { createMemo } = require("../providers/memo.js");
const { createBudget, sharedBudget, HOUR, DAY } = require("../providers/budget.js");
const { UnknownSymbolError } = require("../providers/errors.js");

const SECRET = "s3cr3t-key";
const URL = `https://example.test/query?symbol=AAPL&apikey=${SECRET}`;

const respond = (status, text) => async () => ({ status, ok: status >= 200 && status < 300, text: async () => text });

test("getJson reads JSON and sends a timeout signal and the headers", async () => {
	let seen;
	const fetch = async (url, init) => {
		seen = { url, init };
		return respond(200, "{\"a\":1}")();
	};
	const result = await getJson(URL, { source: "Example", fetch, headers: { Authorization: "Token x" } });
	assert.deepEqual(result, { status: 200, ok: true, body: { a: 1 }, json: true });
	assert.ok(seen.init.signal instanceof AbortSignal);
	assert.equal(seen.init.headers.Authorization, "Token x");
});

test("getJson gives json: false for a body that is not JSON", async () => {
	const result = await getJson(URL, { source: "Example", fetch: respond(200, "<html>") });
	assert.equal(result.json, false);
	assert.equal(result.body, null);
});

test("a network failure is a NetworkError without the URL or the key", async () => {
	const fetch = async (url) => { throw new TypeError(`fetch failed for ${url}`); };
	await assert.rejects(getJson(URL, { source: "Example", fetch }), (error) => {
		assert.equal(error.code, "NETWORK");
		assert.equal(error.message, "Example cannot be reached.");
		assert.ok(!JSON.stringify({ ...error, m: error.message, s: error.stack }).includes(SECRET));
		assert.equal(error.cause, undefined);
		return true;
	});
});

test("a timeout is a NetworkError", async () => {
	// AbortSignal.timeout does not keep Node running; this timer does.
	const fetch = (url, { signal }) => new Promise((resolve, reject) => {
		const keep = setTimeout(() => {}, 1000);
		signal.addEventListener("abort", () => {
			clearTimeout(keep);
			reject(signal.reason);
		});
	});
	await assert.rejects(getJson(URL, { source: "Example", fetch, timeoutMs: 20 }), { code: "NETWORK", message: "Example did not answer in time." });
});

test("statuses every source shares", () => {
	assert.equal(errorForStatus(429, "X").code, "RATE_LIMITED");
	assert.equal(errorForStatus(503, "X").code, "NETWORK");
	assert.equal(errorForStatus(418, "X").message, "X answered with HTTP 418.");
	assert.equal(unreadable("X").message, "X sent an answer that could not be read.");
});

test("the memo keeps an answer until it expires", async () => {
	let t = 0;
	let loads = 0;
	const memo = createMemo({ now: () => t });
	const load = async () => ++loads;
	const expiry = { until: () => 100 };
	assert.equal(await memo.get("k", load, expiry), 1);
	t = 99;
	assert.equal(await memo.get("k", load, expiry), 1);
	t = 100;
	assert.equal(await memo.get("k", load, expiry), 2);
});

test("the memo shares a load in flight", async () => {
	let loads = 0;
	const memo = createMemo({ now: () => 0 });
	const load = async () => { loads++; await new Promise((r) => setTimeout(r, 5)); return "v"; };
	const [a, b] = await Promise.all([memo.get("k", load, { until: () => 10 }), memo.get("k", load, { until: () => 10 })]);
	assert.equal(a, "v");
	assert.equal(b, "v");
	assert.equal(loads, 1);
});

test("the memo keeps an error only when asked to", async () => {
	let loads = 0;
	const memo = createMemo({ now: () => 0 });
	const fail = async () => { loads++; throw new UnknownSymbolError("X"); };
	await assert.rejects(memo.get("a", fail, { until: () => 10 }));
	await assert.rejects(memo.get("a", fail, { until: () => 10 }));
	assert.equal(loads, 2);
	const keep = { until: () => 10, errorUntil: (e) => (e.code === "UNKNOWN_SYMBOL" ? 10 : 0) };
	await assert.rejects(memo.get("b", fail, keep));
	await assert.rejects(memo.get("b", fail, keep), { code: "UNKNOWN_SYMBOL" });
	assert.equal(loads, 3);
});

test("a budget refuses past its limit and starts again in the next window", () => {
	let t = 0;
	const budget = createBudget({ source: "X", limits: [{ per: "hour", limit: 2 }, { per: "day", limit: 3 }], now: () => t });
	budget.take();
	budget.take();
	assert.throws(() => budget.take(), { code: "RATE_LIMITED" });
	t = HOUR;
	budget.take();
	assert.throws(() => budget.take(), { code: "RATE_LIMITED", message: "X: the 3 requests a day are used up." });
	t = DAY;
	budget.take();
	assert.equal(budget.remaining("day"), 2);
});

test("a budget can be used up at once", () => {
	const budget = createBudget({ source: "X", limits: [{ per: "day", limit: 25 }], now: () => 0 });
	budget.exhaust();
	assert.throws(() => budget.take(), { code: "RATE_LIMITED" });
});

test("a budget can use up one window alone", () => {
	let t = 0;
	const budget = createBudget({ source: "X", limits: [{ per: "hour", limit: 50 }, { per: "day", limit: 1000 }], now: () => t });
	budget.exhaust("hour");
	assert.throws(() => budget.take(), { code: "RATE_LIMITED" });
	assert.equal(budget.remaining("day"), 1000);
	t = HOUR;
	budget.take();
	assert.equal(budget.remaining("day"), 999);
});

test("a rate limit names its source", () => {
	assert.equal(errorForStatus(429, "Tiingo").source, "Tiingo");
	const budget = createBudget({ source: "X", limits: [{ per: "day", limit: 0 }], now: () => 0 });
	assert.throws(() => budget.take(), { code: "RATE_LIMITED", source: "X" });
});

test("a shared budget is one per id", () => {
	const make = () => createBudget({ source: "X", limits: [{ per: "day", limit: 1 }] });
	assert.equal(sharedBudget("test:a", make), sharedBudget("test:a", make));
	assert.notEqual(sharedBudget("test:a", make), sharedBudget("test:b", make));
});
