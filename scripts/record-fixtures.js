/**
 * Records the real services' answers for the replay tests:
 *
 *   node --run fixtures:record                  # into test/fixtures/
 *   node --run fixtures:record -- --out <dir>   # somewhere else
 *
 * Tiingo needs TIINGO_KEY (from the environment or `.env`); without it,
 * Tiingo is skipped. It spends 5 of the key's 50 requests an hour.
 * Alpha Vantage uses its documented `demo` key on the documentation's own
 * example request (TIME_SERIES_DAILY for IBM), and the same request with a
 * made-up key: 2 requests, none of a user's 25 a day. Frankfurter
 * needs no key: 2 requests.
 *
 * Tiingo's and Alpha Vantage's numbers are made up before anything is
 * written (their terms do not allow republishing them). A recording keeps
 * the request's path and query without any key, the status, the answer's
 * content type and the body; never a request header.
 */

const { mkdirSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { keyFrom } = require("../test-integration/env.js");
const { scrubTiingo, scrubAlphaVantage, describeRequest } = require("./fixtures.js");

const DAY = 24 * 60 * 60 * 1000;
const TIINGO = "https://api.tiingo.com";
const ALPHA_VANTAGE = "https://www.alphavantage.co/query";
const FRANKFURTER = "https://api.frankfurter.dev/v2/providers/ecb/rates";

const outArg = process.argv.indexOf("--out");
const out = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.join(__dirname, "..", "test", "fixtures");

// One clock for every request, so the dates asked for match `recordedAt`
// (the replay tests run the providers at that moment).
const now = Date.now();
const recordedAt = new Date(now).toISOString();
const from = new Date(now - 30 * DAY).toISOString().slice(0, 10);

const tiingoKey = keyFrom("TIINGO_KEY");
// Made up, of the right shape for each service: never a real key.
const fakeTiingoKey = "0".repeat(40);
const fakeAlphaVantageKey = "not-a-real-key";

/**
 * The recordings to make, per source.
 * @type {{source: string, skip?: string, requests: {name: string, url: string, headers?: object, secrets?: string[], scrub?: (body: any) => any}[]}[]}
 */
const plan = [
	{
		source: "tiingo",
		skip: tiingoKey ? "" : "TIINGO_KEY is not set (in the environment or in .env): Tiingo skipped, no request sent",
		requests: [
			{ name: "quote", url: `${TIINGO}/iex/?tickers=aapl,brk-b`, key: tiingoKey, scrub: (b) => scrubTiingo(b) },
			{ name: "history", url: `${TIINGO}/tiingo/daily/aapl/prices?startDate=${from}`, key: tiingoKey, scrub: (b) => scrubTiingo(b, "AAPL") },
			{ name: "unknown-quote", url: `${TIINGO}/iex/?tickers=zzzqxv`, key: tiingoKey, scrub: (b) => scrubTiingo(b) },
			{ name: "unknown-history", url: `${TIINGO}/tiingo/daily/zzzqxv/prices?startDate=${from}`, key: tiingoKey, scrub: (b) => scrubTiingo(b, "ZZZQXV") },
			{ name: "rejected-key", url: `${TIINGO}/iex/?tickers=aapl`, key: fakeTiingoKey, scrub: (b) => scrubTiingo(b) }
		].map((r) => ({ ...r, headers: { Authorization: `Token ${r.key}`, "Content-Type": "application/json" }, secrets: [r.key] }))
	},
	{
		source: "alphavantage",
		requests: [
			{ name: "daily", url: `${ALPHA_VANTAGE}?function=TIME_SERIES_DAILY&symbol=IBM&apikey=demo`, scrub: scrubAlphaVantage },
			// Alpha Vantage answered this with the series (December 2026): it
			// does not reject a made-up key here. Recorded so that the weekly
			// comparison notices if it starts to.
			{ name: "fake-key", url: `${ALPHA_VANTAGE}?function=TIME_SERIES_DAILY&symbol=IBM&apikey=${fakeAlphaVantageKey}`, scrub: scrubAlphaVantage, secrets: [fakeAlphaVantageKey] }
		]
	},
	{
		source: "frankfurter",
		requests: [
			{ name: "rates", url: `${FRANKFURTER}?from=${from}&base=EUR&quotes=USD` },
			{ name: "unknown-currency", url: `${FRANKFURTER}?from=${from}&base=EUR&quotes=ABC` }
		]
	}
];

/**
 * Asks for one recording and writes it.
 * @param {string} source The source's folder.
 * @param {{name: string, url: string, headers?: object, secrets?: string[], scrub?: Function}} request What to ask.
 */
async function record (source, { name, url, headers = {}, secrets = [], scrub = (b) => b }) {
	const response = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: AbortSignal.timeout(15000) });
	const text = await response.text();
	// A key echoed back in an answer is never written.
	if (secrets.some((s) => s && text.includes(s))) throw new Error(`${source}/${name}: the answer holds the key; nothing written`);
	let body;
	let json = true;
	try {
		body = JSON.parse(text);
	} catch {
		json = false;
	}
	const recording = {
		source,
		recordedAt,
		request: describeRequest(url),
		status: response.status,
		headers: { "content-type": response.headers.get("content-type") || "" },
		...(json ? { body: scrub(body) } : { bodyText: text })
	};
	mkdirSync(path.join(out, source), { recursive: true });
	writeFileSync(path.join(out, source, `${name}.json`), `${JSON.stringify(recording, null, "\t")}\n`);
	process.stdout.write(`${source}/${name}.json: ${response.status} ${recording.headers["content-type"]}\n`);
}

(async () => {
	for (const { source, skip, requests } of plan) {
		if (skip) {
			process.stdout.write(`${skip}\n`);
			continue;
		}
		for (const request of requests) await record(source, request);
	}
})().catch((error) => {
	// The message only: a cause may name a URL.
	process.stderr.write(`Recording failed: ${error.message}\n`);
	process.exitCode = 1;
});
