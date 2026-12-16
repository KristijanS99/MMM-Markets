/**
 * A guard against committing a real API key. GitHub's secret scanning has
 * no pattern for Tiingo (40 hex characters) or Alpha Vantage (16 upper-case
 * letters and digits) keys, so this test looks for them itself.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");

/*
 * The rule, in two forms:
 * - a key name (`tiingoKey`, `alphaVantageKey`, `TIINGO_KEY`,
 *   `TIINGO_API_KEY`, `ALPHAVANTAGE_KEY`, `ALPHA_VANTAGE_KEY`, `apikey`,
 *   `token`, any case), an optional closing quote, `:` or `=`, optional
 *   spaces or tabs and an opening quote, then the value;
 * - `Token ` (Tiingo's Authorization header), then the value.
 * The value is 12 or more letters and digits in a row with at least one
 * digit, as every real Tiingo or Alpha Vantage key has.
 *
 * Spaces never include a line break, so an empty `TIINGO_KEY=` does not read
 * the next line. Placeholders pass because they are empty, start with `$`
 * (`${{ secrets.… }}`, `${KEY}`) or `…`, break the run with a hyphen
 * (`your-tiingo-token`, the tests' fake keys) or hold no digit (identifiers
 * like `tiingoKeyFromEnv`, `YOURALPHAVANTAGEKEY`). Prose that merely
 * mentions a name has no `:` or `=` after it.
 */
const KEY_NEXT_TO_NAME = /(?:tiingoKey|alphaVantageKey|TIINGO(?:_API)?_KEY|ALPHA_?VANTAGE(?:_API)?_KEY|apikey|token)["'`]?[ \t]*[:=][ \t]*["'`]?(?=[A-Za-z]*\d)[A-Za-z0-9]{12,}|Token[ \t]+(?=[A-Za-z]*\d)[A-Za-z0-9]{12,}/i;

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
		`url?apiKey=${alphaLike}`,
		`https://api.tiingo.com/iex/?tickers=AAPL&token=${tiingoLike}`,
		`Authorization: Token ${tiingoLike}`,
		`TIINGO_API_KEY=${tiingoLike}`,
		`ALPHA_VANTAGE_KEY=${alphaLike}`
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
		`uses: actions/checkout@${tiingoLike} # v7`,
		"tiingoKey: tiingoKeyFromEnv,",
		"apiKey: providerApiKey",
		"ALPHAVANTAGE_KEY=YOURALPHAVANTAGEKEY"
	]) {
		assert.equal(holdsKey(text), false, text);
	}
});

test("no tracked file holds a key", () => {
	const root = path.join(__dirname, "..");
	const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
	assert.ok(files.length > 0, "git ls-files listed no files");
	// A tracked file deleted in the working tree has nothing to read. Only
	// names are reported, never the matching text.
	const offenders = files
		.map((file) => path.join(root, file))
		.filter((file) => existsSync(file) && holdsKey(readFileSync(file, "latin1")))
		.map((file) => path.relative(root, file));
	assert.deepEqual(offenders, [], `These files look like they hold an API key: ${offenders.join(", ")}`);
});
