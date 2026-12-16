/**
 * Replays the recorded answers in `test/fixtures/` (see its README) through
 * the fake fetch: each request gets the recorded status, content type and
 * body of the first recording whose route matches its URL.
 */

const { readFileSync } = require("node:fs");
const path = require("node:path");
const { fakeFetch } = require("./fake-fetch.js");

const DIR = path.join(__dirname, "fixtures");

/**
 * A recording.
 * @param {string} source The source's folder ("tiingo", "alphavantage", "frankfurter").
 * @param {string} name The recording's name, without ".json".
 * @returns {{source: string, recordedAt: string, request: string, status: number, headers: object, body?: any, bodyText?: string}} The recording (`bodyText` when the body is not JSON).
 */
function recording (source, name) {
	return JSON.parse(readFileSync(path.join(DIR, source, `${name}.json`), "utf8"));
}

/**
 * A fake fetch that answers from recordings.
 * @param {[(url: string) => boolean, object][]} routes A test for the URL and the recording to answer with, tried in order.
 * @returns {Function} The fake fetch (with `calls` and `urls`).
 */
function replay (routes) {
	return fakeFetch((url) => {
		const route = routes.find(([matches]) => matches(url));
		if (!route) throw new Error(`No recording for ${new URL(url).pathname}`);
		const { status, headers, body, bodyText } = route[1];
		// A body that is not JSON is recorded as text, and replayed as is.
		return { status, headers, body: bodyText ?? JSON.stringify(body) };
	});
}

module.exports = { recording, replay, DIR };
