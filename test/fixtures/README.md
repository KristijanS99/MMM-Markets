# Recorded answers

Real answers of the price sources, replayed by [`test/replay.test.js`](../replay.test.js) in every `node --run test`, through the fake fetch and the real providers. Each file holds one answer: the request's path and query (never a key, never a request header), the status, the answer's `content-type`, the body, and `recordedAt` (the replay tests run the providers at that moment).

## Where each recording came from

| File | Request | Answer |
| --- | --- | --- |
| `tiingo/quote.json` | IEX quotes for AAPL and BRK.B in one request, with the maintainer's own key | 200, one row per ticker |
| `tiingo/history.json` | AAPL's daily prices for the last 30 days | 200, one row per trading day |
| `tiingo/unknown-quote.json` | IEX quote for ZZZQXV, a ticker that does not exist | 200, an empty array |
| `tiingo/unknown-history.json` | ZZZQXV's daily prices | 404, `{"detail": "Error: Ticker 'ZZZQXV' not found"}` |
| `tiingo/rejected-key.json` | IEX quote for AAPL with a made-up token (40 zeros) | 403, `{"detail": "Invalid token."}` |
| `alphavantage/daily.json` | `TIME_SERIES_DAILY` for IBM with Alpha Vantage's documented `demo` key, exactly the example request from its documentation (the provider adds `outputsize=compact`, the default; the demo key refuses any other request) | 200, the last 100 trading days |
| `alphavantage/unknown-symbol.json` | `TIME_SERIES_DAILY` for ZZZQXV with a made-up key (`not-a-real-key`) | 200, `{"Error Message": "Invalid API call. …"}` |
| `frankfurter/rates.json` | ECB rates for EUR/USD over the last 30 days | 200, one row per working day |
| `frankfurter/unknown-currency.json` | ECB rates for EUR/ABC | 422, `invalid currency: ABC` |

## Made-up numbers

Tiingo's and Alpha Vantage's terms do not allow republishing their data, so **every price, volume and other market number in `tiingo/` and `alphavantage/` is made up** when it is recorded (`scripts/fixtures.js`): plausible, deterministic values of the same type and precision. Dates, timestamps, tickers, field names, nulls, status codes, error bodies and the structure are the services' own.

The `frankfurter/` rates are real: euro foreign exchange reference rates from the European Central Bank, through [Frankfurter](https://frankfurter.dev). Source: ECB. The ECB allows their reuse with the source credited.

## Not recorded, or not fully

These are covered by hand-written answers in `tiingo.test.js` and `alphavantage.test.js` instead:

- **Rate limits** (Tiingo's 429, Alpha Vantage's `Note` and `Information`): recording one would use up a plan.
- **Alpha Vantage's rejected key:** Alpha Vantage accepted a made-up key on its demo example (it sent the full series), so its rejected-key answer could not be recorded.

In `tiingo/quote.json`, recorded while the market was open, `last`, `lastSize`, `bidPrice`, `bidSize`, `askPrice`, `askSize`, `lastSaleTimestamp` and `quoteTimestamp` are null in every row, so their types are not checked: the weekly comparison treats a null as matching any type.

## Refreshing

```bash
node --run fixtures:record                    # writes test/fixtures/; reads TIINGO_KEY from the environment or .env
node --run fixtures:check -- <folder>         # compares a folder of new recordings with these, by shape
```

A refresh spends 5 Tiingo requests (of the key's 50 an hour), 2 Alpha Vantage requests (with the `demo` key and a made-up one, none of yours) and 2 Frankfurter requests. Without `TIINGO_KEY`, Tiingo is skipped. `-- --only <source>` records one source alone. Review the diff before committing: no key may appear (`test/no-keys.test.js` checks every tracked file), and the replay tests must still pass.

Every week the `Integration` workflow records into a temporary folder and runs the check against these files. A different status, media type or body shape (a field added, removed or of another type) fails the run and uploads the new recordings as the `recorded-answers` artifact. New prices are not a change. In CI a source that was not recorded (a missing secret) fails the check too; an Alpha Vantage rate-limit answer (the demo key on GitHub's shared addresses) is a warning, "rate limited, not compared".
