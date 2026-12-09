/**
 * The one way providers talk to the network: a GET that ends after a time
 * limit and that never puts the URL (which may hold a key in its query),
 * a header or the underlying error into a message.
 */

const { NetworkError, RateLimitedError } = require("./errors.js");

const TIMEOUT_MS = 10 * 1000;

/**
 * Fetches a URL and reads its body as JSON.
 * @param {string} url The URL.
 * @param {{source: string, fetch?: Function, headers?: object, timeoutMs?: number}} options The source's name (for messages), the fetch to use, request headers and the time limit.
 * @returns {Promise<{status: number, ok: boolean, body: any, json: boolean}>} The status and the body (`json` is false when the body is not JSON; `body` is then null).
 */
async function getJson (url, { source, fetch = globalThis.fetch, headers = {}, timeoutMs = TIMEOUT_MS }) {
	let response;
	let text;
	try {
		response = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: AbortSignal.timeout(timeoutMs) });
		text = await response.text();
	} catch (error) {
		const late = error && (error.name === "TimeoutError" || error.name === "AbortError");
		// The error itself is dropped: its message or cause may name the URL.
		throw new NetworkError(late ? `${source} did not answer in time.` : `${source} cannot be reached.`);
	}
	let body = null;
	let json = false;
	try {
		body = JSON.parse(text);
		json = true;
	} catch {
		// Not JSON: `body` stays null.
	}
	return { status: response.status, ok: response.ok, body, json };
}

/**
 * The error for an answer that is not a success, for the statuses every
 * source shares: too many requests and a server-side failure.
 * @param {number} status The HTTP status.
 * @param {string} source The source's name.
 * @returns {Error} The error to throw.
 */
function errorForStatus (status, source) {
	if (status === 429) return new RateLimitedError(`${source} refused: too many requests.`, source);
	if (status >= 500) return new NetworkError(`${source} is not available right now (HTTP ${status}).`);
	return new Error(`${source} answered with HTTP ${status}.`);
}

/**
 * The error for a successful answer that cannot be read.
 * @param {string} source The source's name.
 * @returns {Error} The error to throw.
 */
function unreadable (source) {
	return new Error(`${source} sent an answer that could not be read.`);
}

module.exports = { getJson, errorForStatus, unreadable, TIMEOUT_MS };
