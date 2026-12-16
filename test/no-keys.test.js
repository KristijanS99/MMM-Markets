/**
 * A guard against committing a real API key. GitHub's secret scanning has
 * no pattern for Tiingo (40 hex characters) or Alpha Vantage (16 upper-case
 * letters and digits) keys, so this test looks for them itself.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");

/*
 * The rule: one of the key names, an optional closing quote, then `:` or
 * `=`, optional spaces or tabs (never a line break, so an empty
 * `TIINGO_KEY=` does not read the next line) and an opening quote, then 12
 * or more letters and digits in a row. Placeholders pass because they are empty, start with `$`
 * (`${{ secrets.… }}`, `${KEY}`) or `…`, or break the run with a hyphen
 * (`your-tiingo-token`, the tests' fake keys). Prose that merely mentions a
 * name has no `:` or `=` after it.
 */
const KEY_NEXT_TO_NAME = /(?:tiingoKey|alphaVantageKey|TIINGO_KEY|ALPHAVANTAGE_KEY|apikey)["'`]?[ \t]*[:=][ \t]*["'`]?[A-Za-z0-9]{12,}/i;

/**
 * Whether a text holds a key-shaped value next to a key's name.
 * @param {string} text The text to search.
 * @returns {boolean} True when it looks like a key was committed.
 */
const holdsKey = (text) => KEY_NEXT_TO_NAME.test(text);

// Planted keys are built at run time, so this file itself stays clean.
const tiingoLike = "0123456789abcdef".repeat(3).slice(0, 40);
const alphaLike = "ABCD1234EFGH5678";

test("a key-shaped value next to a key's name is found", () => {
	for (const text of [
		`tiingoKey: "${tiingoLike}",`,
		`alphaVantageKey: '${alphaLike}'`,
		`"tiingoKey": "${tiingoLike}"`,
		`TIINGO_KEY=${tiingoLike}`,
		`export ALPHAVANTAGE_KEY="${alphaLike}"`,
		`https://www.alphavantage.co/query?symbol=IBM&apikey=${alphaLike}`,
		`url?apiKey=${alphaLike}`
	]) {
		assert.equal(holdsKey(text), true, text);
	}
});

test("placeholders and mentions pass", () => {
	for (const text of [
		"tiingoKey: \"your-tiingo-token\",",
		"tiingoKey: \"…\"",
		"tiingoKey: \"\",",
		"TIINGO_KEY=",
		"TIINGO_KEY=\nALPHAVANTAGE_KEY=",
		"TIINGO_KEY: ${{ secrets.TIINGO_API_KEY }}",
		"&apikey=${encodeURIComponent(key)}",
		"apikey=${SECRET}",
		"tiingoKey: \"tiingo-test-key-123\"",
		"set tiingoKey or alphaVantageKey (see the README)",
		"tiingoKey?: string, alphaVantageKey?: string",
		`uses: actions/checkout@${tiingoLike} # v7`
	]) {
		assert.equal(holdsKey(text), false, text);
	}
});

test("no tracked file holds a key", () => {
	const root = path.join(__dirname, "..");
	const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
	assert.ok(files.length > 0, "git ls-files listed no files");
	// Only names are reported, never the matching text.
	const offenders = files.filter((file) => holdsKey(readFileSync(path.join(root, file), "latin1")));
	assert.deepEqual(offenders, [], `These files look like they hold an API key: ${offenders.join(", ")}`);
});
