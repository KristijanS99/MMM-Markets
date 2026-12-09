# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The module skeleton for MagicMirror² 2.38 and later.
- Three layouts (`rows`, `tiles`, `featured`) and two colour modes (`soft`, `mono`).
- States for loading, a closed market, old prices, no connection and an unknown symbol.
- A provider interface with a demo provider (made-up prices, no network).
- Live exchange rates: the European Central Bank's daily reference rates through Frankfurter, no key needed, asked for at most once an hour.
- Live stocks with your own key: Tiingo (`tiingoKey`) or Alpha Vantage (`alphaVantageKey`, one request per stock per day), chosen with `stockProvider` or by which key is set; a request budget per key keeps within each free plan.
- `currencyProvider` and `stockProvider` options; `provider: "demo"` still shows made-up prices for everything.
- A stock without a key shows "Needs an API key"; a refused key shows "Tiingo rejected the key" (or Alpha Vantage); a stock that hits the source's rate limit before its first price shows "Rate limit reached".
- The footer credits the data shown ("Data: Tiingo", "Data: Alpha Vantage", "Rates: ECB") and reads "Reference rates · ECB" for currencies only.
- Market hours of the US regular session, computed in New York time (no holiday calendar).
- Every request ends after 10 seconds; no URL, header or key is ever logged or shown.
- Screen readers hear a change's direction as a word ("up", "down", translatable) instead of the arrow, which stays as it was on screen.
- Integration tests against the real sources (`node --run test:integration`), reading keys from the environment or a gitignored `.env`; they run weekly and on demand on GitHub, never for pull requests.

### Changed

- Real prices by default: currencies use the ECB's rates out of the box. The demo needs `provider: "demo"`.
- Tiingo's last prices of all stocks come in one request per update instead of one per stock, so the free plan's 50 requests an hour cover about 40 stocks instead of about 7.
- Every CSS class the module creates starts with `mkt-` (`mkt-row`, `mkt-tile`, `mkt-up`, …; the root keeps `mmm-markets`, with `mkt-rows`, `mkt-tiles` or `mkt-featured` and `mkt-soft` or `mkt-mono`), so another module's styles for common words like `.row` cannot reach it. A `custom.css` written for the old names needs the prefix.

### Fixed

- The footer no longer reads "Reference rates" when no symbol has a price.
- After the close, a Tiingo price is dated at the close, not at Tiingo's later refresh, and no longer adds a second point for the same day to the chart.
- A Tiingo refusal for too many requests uses up the hour: no more requests are sent until it ends. A rejected Tiingo key is not tried again for an hour, and a Tiingo error about the token counts as a rejected key.
- Tiingo share classes such as `BRK.B` are asked for as Tiingo writes them (`brk-b`).
- Narrow regions no longer overflow: in rows the chart column shrinks and long symbols are cut short with an ellipsis (down to about 15.6 rem), the featured layout's list below the chart falls to one column under about 17 rem, and the footer wraps. Normal widths look as before.
- Alpha Vantage symbols are asked for one at a time, and only a notice about the daily limit stops requests for the rest of the day.
- While the market is closed, a Tiingo price from after the close is kept until the market opens instead of being asked for every hour.
- Daily reference rates show as old only after five days, so Easter does not mark them.
- A missing key is logged once as a warning, not as an error; a rate limit is logged once per key, as a warning.
