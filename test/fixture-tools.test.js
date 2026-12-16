const { test } = require("node:test");
const assert = require("node:assert/strict");
const { scrubTiingo, scrubAlphaVantage, shapeOf, shapeDifferences, describeRequest, mediaType } = require("../scripts/fixtures.js");

const decimals = (x) => (String(x).split(".")[1] || "").length;

test("Tiingo numbers are made up, with the same type and precision; dates, tickers and the rest stay", () => {
	const real = [
		{ ticker: "AAPL", timestamp: "2026-12-15T21:00:00+00:00", tngoLast: 251.37, last: 251.4, prevClose: 249.12, volume: 41234567, bidPrice: null, open: 250 },
		{ date: "2026-12-14T00:00:00.000Z", close: 249.12, adjClose: 249.12, volume: 38000000, divCash: 0.26, splitFactor: 1.0 }
	];
	const made = scrubTiingo(real);
	assert.equal(made[0].ticker, "AAPL");
	assert.equal(made[0].timestamp, real[0].timestamp);
	assert.equal(made[1].date, real[1].date);
	assert.equal(made[0].bidPrice, null);
	for (const [i, key] of [[0, "tngoLast"], [0, "prevClose"], [0, "volume"], [1, "close"], [1, "volume"]]) {
		assert.notEqual(made[i][key], real[i][key], `${key} is made up`);
		assert.equal(typeof made[i][key], "number");
		assert.ok(made[i][key] > 0, `${key} is positive`);
		assert.ok(decimals(made[i][key]) <= Math.max(decimals(real[i][key]), 0), `${key} keeps its precision`);
	}
	assert.ok(Number.isInteger(made[0].volume));
	assert.ok(Number.isInteger(made[0].open), "a whole number stays whole");
	assert.equal(made[1].divCash, 0, "no real dividend is kept");
	assert.equal(made[1].splitFactor, 1);
	assert.deepEqual(scrubTiingo(real), made, "deterministic");
	assert.deepEqual(scrubTiingo({ detail: "Error: Ticker 'ZZZQXV' not found" }), { detail: "Error: Ticker 'ZZZQXV' not found" }, "error bodies stay");
});

test("Tiingo's made-up prices are plausible: high above low, close in between", () => {
	const [row] = scrubTiingo([{ date: "2026-12-14T00:00:00.000Z", open: 1.5, high: 2.5, low: 1.25, close: 2, adjOpen: 1.5, adjHigh: 2.5, adjLow: 1.25, adjClose: 2 }]);
	assert.ok(row.low <= row.close && row.close <= row.high);
	assert.ok(row.low <= row.open && row.open <= row.high);
});

test("Alpha Vantage's numeric strings are made up with the same decimals; Meta Data and dates stay", () => {
	const real = {
		"Meta Data": { "2. Symbol": "IBM", "3. Last Refreshed": "2026-12-15" },
		"Time Series (Daily)": { "2026-12-15": { "1. open": "245.1200", "4. close": "246.0000", "5. volume": "3843211" } }
	};
	const made = scrubAlphaVantage(real);
	assert.deepEqual(made["Meta Data"], real["Meta Data"]);
	const row = made["Time Series (Daily)"]["2026-12-15"];
	assert.match(row["1. open"], /^\d+\.\d{4}$/);
	assert.match(row["5. volume"], /^\d+$/);
	assert.notEqual(row["4. close"], "246.0000");
	assert.deepEqual(scrubAlphaVantage({ "Error Message": "Invalid API call." }), { "Error Message": "Invalid API call." });
});

test("a request is described without a key", () => {
	assert.equal(describeRequest("https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=IBM&apikey=demo"), "GET /query?function=TIME_SERIES_DAILY&symbol=IBM");
	assert.equal(describeRequest("https://api.tiingo.com/iex/?tickers=aapl,brk-b"), "GET /iex/?tickers=aapl,brk-b");
	assert.equal(mediaType("application/json; charset=utf-8"), "application/json");
	assert.equal(mediaType(null), "");
});

test("the shape is keys, types and element shapes, not values", () => {
	assert.deepEqual(shapeOf([{ a: 1, b: "x" }, { a: 2, b: "y" }]), { "[]": { a: "number", b: "string" } });
	assert.deepEqual(shapeOf([]), { "[]": null });
	// Dates as keys (Alpha Vantage's series) are one key, "<date>".
	assert.deepEqual(shapeOf({ "2026-12-15": { c: "1" }, "2026-12-14": { c: "2" } }), { "<date>": { c: "string" } });
	assert.deepEqual(shapeOf([{ a: null }, { a: 1 }]), { "[]": { a: "number" } }, "null merges with a type");
});

test("shape differences: a new or missing key, a changed type; new prices are not a difference", () => {
	const before = shapeOf([{ ticker: "AAPL", last: 1.5, volume: 10 }]);
	assert.deepEqual(shapeDifferences(before, shapeOf([{ ticker: "AAPL", last: 300.25, volume: 99 }, { ticker: "BRK-B", last: 2, volume: 1 }])), []);
	assert.deepEqual(shapeDifferences(before, shapeOf([{ ticker: "AAPL", last: null, volume: 10 }])), [], "a value that is null today is not a change");
	assert.deepEqual(shapeDifferences(before, shapeOf([{ ticker: "AAPL", last: "1.5", volume: 10, extra: true }])), [
		"$[].extra: new",
		"$[].last: number became string"
	]);
	assert.deepEqual(shapeDifferences(before, shapeOf({ detail: "x" })), ["$: array became object"]);
	assert.deepEqual(shapeDifferences(shapeOf([]), shapeOf([{ a: 1 }])), ["$[]: empty became {a}"]);
});

test("the weekly check: new prices pass; a changed status, type or field fails; a skipped source fails only in CI; a rate limit is a warning", () => {
	const { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } = require("node:fs");
	const os = require("node:os");
	const path = require("node:path");
	const { check } = require("../scripts/check-fixtures.js");
	const committed = path.join(__dirname, "fixtures");
	const fresh = mkdtempSync(path.join(os.tmpdir(), "mmm-fixtures-"));
	try {
		cpSync(committed, fresh, { recursive: true });
		rmSync(path.join(fresh, "README.md"), { force: true });
		const edit = (file, change) => {
			const rec = JSON.parse(readFileSync(path.join(fresh, file), "utf8"));
			change(rec);
			writeFileSync(path.join(fresh, file), JSON.stringify(rec));
		};
		edit("frankfurter/rates.json", (rec) => {
			rec.recordedAt = "2027-01-01T00:00:00.000Z";
			rec.body = rec.body.map((row) => ({ ...row, rate: row.rate * 1.1 }));
			rec.headers["content-type"] = "application/json; charset=UTF-8";
		});
		assert.equal(check(fresh, committed).failed, false, "new values, same shape");

		rmSync(path.join(fresh, "tiingo"), { recursive: true });
		const skipped = check(fresh, committed);
		assert.equal(skipped.failed, false, "a skipped source passes on a maintainer's machine");
		assert.ok(skipped.lines.includes("tiingo/quote.json: not recorded again, not compared"));
		assert.equal(check(fresh, committed, { ci: true }).failed, true, "in CI a skipped source (a missing key) fails");

		edit("alphavantage/daily.json", (rec) => {
			rec.body = { Information: "Thank you for using Alpha Vantage! Our standard API rate limit is 25 requests per day." };
		});
		const limited = check(fresh, committed);
		assert.equal(limited.failed, false, "a rate limit is not a shape change");
		assert.deepEqual(limited.warnings, ["alphavantage/daily.json: rate limited, not compared"]);
		assert.ok(limited.lines.includes("::warning::alphavantage/daily.json: rate limited, not compared"));

		edit("frankfurter/unknown-currency.json", (rec) => {
			rec.status = 404;
		});
		edit("alphavantage/daily.json", (rec) => {
			rec.body = { ...JSON.parse(readFileSync(path.join(committed, "alphavantage/daily.json"), "utf8")).body, Extra: "x" };
		});
		const report = check(fresh, committed);
		assert.equal(report.failed, true);
		assert.match(report.lines.join("\n"), /unknown-currency\.json: CHANGED\n {2}status 422 became 404/);
		assert.match(report.lines.join("\n"), /daily\.json: CHANGED\n {2}\$\.Extra: new/);
	} finally {
		rmSync(fresh, { recursive: true, force: true });
	}
});
