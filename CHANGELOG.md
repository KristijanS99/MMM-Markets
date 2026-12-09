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
- A stock without a key shows "Needs an API key"; a refused key shows "Tiingo rejected the key" (or Alpha Vantage).
- The footer credits the data shown ("Data: Tiingo", "Data: Alpha Vantage", "Rates: ECB") and reads "Reference rates · ECB" for currencies only.
- Market hours of the US regular session, computed in New York time (no holiday calendar).
- Every request ends after 10 seconds; no URL, header or key is ever logged or shown.

### Changed

- Real prices by default: currencies use the ECB's rates out of the box. The demo needs `provider: "demo"`.

### Fixed

- The footer no longer reads "Reference rates" when no symbol has a price.
