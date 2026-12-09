/**
 * Shared set-up for the integration tests: loads a `.env` in the repository
 * root when there is one (it is gitignored), and wraps the real fetch so
 * that a test can count its requests and describe the answers without ever
 * showing a key or a full URL.
 */

const path = require("node:path");

try {
	process.loadEnvFile(path.join(__dirname, "..", ".env"));
} catch {
	// No .env: the keys come from the environment, or the tests skip.
}

/**
 * A key from the environment, or "" when it is not set.
 * @param {string} name The variable's name.
 * @returns {string} The key.
 */
function keyFrom (name) {
	return (process.env[name] || "").trim();
}

/**
 * The reason a provider's tests skip, or false when its key is set.
 * @param {string} name The variable's name.
 * @returns {string|false} The reason.
 */
function skipWithout (name) {
	return keyFrom(name) ? false : `${name} is not set (in the environment or in .env): skipped, no request sent`;
}

/**
 * The real fetch, counting requests and recording what came back: the
 * path (never the host, the query or a header), the status and a short
 * summary of the body.
 * @returns {Function & {count: number, seen: {path: string, status: number, summary: string}[]}} The fetch.
 */
function recordingFetch () {
	const seen = [];
	const fetch = async (url, init) => {
		fetch.count += 1;
		const response = await globalThis.fetch(url, init);
		const text = await response.text();
		seen.push({ path: new URL(url).pathname, status: response.status, summary: summarise(text) });
		return { status: response.status, ok: response.ok, text: async () => text };
	};
	fetch.count = 0;
	fetch.seen = seen;
	return fetch;
}

/**
 * A short, key-free description of a body: the tickers of an array of
 * rows, or the keys and any "detail" of an object.
 * @param {string} text The body.
 * @returns {string} The summary.
 */
function summarise (text) {
	let body;
	try {
		body = JSON.parse(text);
	} catch {
		return `not JSON (${text.length} characters)`;
	}
	if (Array.isArray(body)) {
		const tickers = body.map((row) => row && row.ticker).filter(Boolean);
		return `array of ${body.length}${tickers.length ? ` (tickers ${tickers.join(", ")})` : ""}`;
	}
	if (body && typeof body === "object") {
		const detail = typeof body.detail === "string" ? `, detail "${body.detail.slice(0, 120)}"` : "";
		return `object with keys ${Object.keys(body).slice(0, 6).join(", ")}${detail}`;
	}
	return typeof body;
}

module.exports = { keyFrom, skipWithout, recordingFetch };
