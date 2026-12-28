# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.1] - 2026-12-28

### Fixed

- The module no longer stops another module from loading, or fails to load itself, when both use the same internal name (`LANGUAGES` or `SVG_NS`).

## [1.1.0] - 2026-12-16

### Added

- A troubleshooting section in the README: what each message on the mirror means and what to do.
- Community translations: a language is `translations/<code>.json` plus its code in `LANGUAGES` in `MMM-Markets.js`; a unit test checks its keys and placeholders against English, and a language that isn't registered shows English ([Translations](CONTRIBUTING.md#translations)).

### Fixed

- Tiingo: with more than about 44 stocks, every stock showed "Rate limit reached" in the first hour, because the histories used up the hour before the last prices were asked for. Histories now leave 6 requests of each hour to the last prices: every stock gets its price at once (a stock Tiingo has no last price for waits for its history, so it may show "Rate limit reached" until the next hour), and the charts that do not fit load in the next hour.
- Tiingo: tickers that are the same to Tiingo (`BRK.B` and `BRK-B`) are asked for once in the request for last prices; each still gets its price.
- The `rows` layout no longer overflows in regions narrower than about 15.6rem: the chart shrinks first, then the symbol, price and change are cut short with an ellipsis.

## [1.0.0] - 2026-12-14

### Added

- A module for MagicMirror² 2.38 and later with three layouts (`rows`, `tiles`, `featured`) and two colour modes (`soft`, `mono`).
- States for loading, a closed market, old prices, no connection, a rate limit, a missing or rejected key and an unknown symbol.
- Live exchange rates: the European Central Bank's daily reference rates through Frankfurter, no key needed, asked for at most once an hour.
- Live stocks with your own key: Tiingo (`tiingoKey`, one request for the last prices of all stocks) or Alpha Vantage (`alphaVantageKey`, one request per stock per day), chosen with `stockProvider` or by which key is set. A request budget per key keeps within each free plan.
- `provider: "demo"` shows made-up prices for everything, with no network.
- The footer credits the data shown ("Data: Tiingo", "Data: Alpha Vantage", "Rates: ECB").
- Market hours of the US regular session, computed in New York time (no holiday calendar).
- Every request ends after 10 seconds; no URL, header or key is ever logged or shown.
- A currency pair without a configured `name` is named after its currencies in the mirror's language ("Euro / US Dollar"), so its row is as tall as a named stock's.
- Every CSS class the module creates starts with `mkt-`; the root is `mmm-markets`.
- Screen readers hear a change's direction as a word ("up", "down").
- Integration tests against the real sources (`node --run test:integration`), reading keys from the environment or a gitignored `.env`; they run weekly and on demand on GitHub, never for pull requests.

[Unreleased]: https://github.com/KristijanS99/MMM-Markets/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/KristijanS99/MMM-Markets/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/KristijanS99/MMM-Markets/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/KristijanS99/MMM-Markets/releases/tag/v1.0.0
