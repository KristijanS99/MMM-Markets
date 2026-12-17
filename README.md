# MMM-Markets

[![CI](https://github.com/KristijanS99/MMM-Markets/actions/workflows/ci.yml/badge.svg)](https://github.com/KristijanS99/MMM-Markets/actions/workflows/ci.yml)

A [MagicMirror²](https://magicmirror.builders) module that shows stocks and currencies with quiet line charts, in three layouts.

![MMM-Markets on a mirror: three stocks and two currency pairs with 30-day charts, live prices from Tiingo and the ECB](screenshots/screenshot.png)

Exchange rates come from the European Central Bank (no key needed); stocks need your own free [Tiingo](https://www.tiingo.com) or [Alpha Vantage](https://www.alphavantage.co) key. See [Data sources and terms](#data-sources-and-terms).

The three layouts, `rows`, `tiles` and `featured`, shown with made-up prices (`provider: "demo"`):

![Rows, tiles and featured layouts with demo prices](screenshots/three-layouts.png)

## Requirements

- MagicMirror² 2.38 or later
- Node.js 22 or later

## Install

```bash
cd ~/MagicMirror/modules
git clone https://github.com/KristijanS99/MMM-Markets
cd MMM-Markets
npm ci --omit=dev
```

## Update

```bash
cd ~/MagicMirror/modules/MMM-Markets
git pull
npm ci --omit=dev
```

## Configuration

Add the module to the `modules` array in `config/config.js`:

```js
{
	module: "MMM-Markets",
	position: "top_left",
	config: {
		layout: "rows",
		colors: "soft",
		tiingoKey: "your-tiingo-token", // secret: see "Data sources and terms"
		symbols: [
			{ symbol: "AAPL", type: "stock" },
			{ symbol: "MSFT", name: "Microsoft", type: "stock" },
			{ symbol: "EUR/USD", type: "currency" }
		]
	}
},
```

Without a key, currencies show live rates and every stock shows "Needs an API key". Treat `config.js` as a secret once it holds a key: don't paste it into forum posts or issues.

| Option | Default | What it does |
| --- | --- | --- |
| `layout` | `"rows"` | `"rows"`: one line per symbol. `"tiles"`: a grid of cards. `"featured"`: one symbol large with a 30-day chart, rotating through the list, the others in a compact list below. |
| `colors` | `"soft"` | `"soft"`: rises in soft green, falls in soft red. `"mono"`: no colour; arrows show the direction and falling lines are dashed. |
| `symbols` | five examples | The list to show. Each entry has `symbol` (a ticker such as `"AAPL"`, or a pair such as `"EUR/USD"`), an optional `name` (a currency pair without one is named after its currencies in the mirror's language, such as "Euro / US Dollar"), and `type`: `"stock"` or `"currency"`. |
| `updateInterval` | `300000` | Milliseconds between price updates. |
| `rotateInterval` | `15000` | Milliseconds each symbol stays in front in the featured layout. |
| `showFooter` | `true` | Shows the market state and the time of the last update. |
| `tiingoKey` | none | **Secret.** Your own Tiingo API token, for stocks. |
| `alphaVantageKey` | none | **Secret.** Your own Alpha Vantage API key, for stocks. |
| `stockProvider` | automatic | `"tiingo"`, `"alphavantage"` or `"demo"`. Left out: Tiingo when `tiingoKey` is set, else Alpha Vantage when `alphaVantageKey` is set; with no key each stock shows "Needs an API key". |
| `currencyProvider` | `"frankfurter"` | `"frankfurter"`: the European Central Bank's daily reference rates, no key. `"demo"`: made-up rates. |
| `provider` | none | `"demo"`: made-up prices for everything, no network (the layouts picture uses it). Leave it out for real prices. |
| `demoState` | `"live"` | With the demo, the state to show: `"live"`, `"loading"`, `"closed"`, `"stale"`, `"offline"` or `"connection-lost"`. The symbol `UNKNOWN` shows how an unknown symbol looks. |

The options are also described in [`config.schema.json`](config.schema.json).

## Data sources and terms

MMM-Markets uses only sources whose terms allow this use (checked December 2026). The footer credits the source of what is shown ("Data: Tiingo", "Data: Alpha Vantage", "Rates: ECB"), as their terms ask.

### Currencies: European Central Bank, through Frankfurter

Exchange rates come from the [European Central Bank](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) through [Frankfurter](https://frankfurter.dev). No key is needed. These are **daily reference rates, for information only**: the ECB publishes them once per working day at about 16:00 Central European time, and they are not the rates at which you can trade. The change shown is against the previous published day. The module asks for a pair at most once an hour.

### Stocks: your own Tiingo or Alpha Vantage key

The module never ships a key. Get your own free one:

- **Tiingo** (recommended): sign up at [tiingo.com](https://www.tiingo.com), then copy the token from your account's API page into `tiingoKey`. The free plan covers **US stocks**, allows 50 requests an hour and 1,000 a day, and is for personal use. The last prices of all your stocks come in **one request**, at most every 10 minutes while the market is open (6 an hour) and about once a day while it is closed; each stock then costs 1 request a day for its 30-day history (a stock Tiingo has no last price for costs 1 more every 6 hours). Histories leave the last 6 requests of each hour to the last prices, so **every stock gets its price in the first hour**, however long the list (a stock Tiingo has no last price for waits for its history, so it may show "Rate limit reached" until the next hour). When every history loads at once (the first hour), the hourly limit of 50 has room for **44 histories**; the charts of the other stocks appear in the next hour, 44 more each hour. These numbers are for one module instance: a second instance with the same key sends its own request for last prices, and every history loads again after MagicMirror² restarts.
- **Alpha Vantage**: claim a free key at [alphavantage.co/support](https://www.alphavantage.co/support/#api-key) and put it into `alphaVantageKey`. The free plan allows **25 requests a day** and gives **end-of-day** prices: the module spends one request per stock per day (closing price, previous close and history together), so keep the list under 25 stocks. The footer then says when the last price is from.

The module's helper sends the key only to its source (Tiingo in a request header; Alpha Vantage requires it in the address) and never logs it. But MagicMirror² serves its whole config, keys included, to every browser that can open the mirror page. So don't make your mirror reachable from outside your own network. The keys are free: if one leaks, regenerate it in your Tiingo or Alpha Vantage account.

### Market hours

"Market open" and "Market closed · opens …" follow the US regular session, 09:30 to 16:00 New York time, Monday to Friday. There is **no holiday calendar**: on a market holiday the footer says "Market open" and the prices show as old.

### Disclaimer

Prices may be delayed, end-of-day or wrong. Nothing this module shows is investment advice. MMM-Markets is not affiliated with, or endorsed by, the European Central Bank, Frankfurter, Tiingo or Alpha Vantage.

## Troubleshooting

What each message on the mirror means, and what to do about it. After you change `config.js`, restart MagicMirror² so that the module reads it again.

### "Needs an API key"

A stock shows "Needs an API key" when the stock source has no key: neither key is set, or `stockProvider` names a source whose key is empty (currencies need no key). Get a free key (see [Data sources and terms](#data-sources-and-terms)), put it in the module's config and restart MagicMirror².

### "Tiingo rejected the key" or "Alpha Vantage rejected the key"

The source refused the key: it is mistyped, has quotes in it, or was regenerated in your account. Copy the key again from your Tiingo or Alpha Vantage account and restart MagicMirror². After a rejection the module does not try a Tiingo key again for an hour, so a restart is the quick way to try a fixed one.

**A wrong Alpha Vantage key may not say so.** Alpha Vantage may answer a wrong key with the same "Invalid API call" error it uses for an unknown symbol, and the module can only tell them apart when the error mentions the key. So with a wrong Alpha Vantage key your stocks may show "Unknown symbol" instead. If every stock says "Unknown symbol", check the key first.

### "Rate limit reached"

The source's free plan is used up for now. Stocks that already have a price keep it; stocks that have not loaded yet show "Rate limit reached" until the limit resets:

- **Tiingo:** at the start of the next hour (the plan allows 50 requests an hour), or at midnight UTC when the 1,000 a day are used up. With a long list of stocks the module leaves room for the last prices, so this mostly means something else uses the key too (see below), or, in the first hour, a stock Tiingo has no last price for, which waits for its history. Charts that do not fit in the first hour load in the next one, without this message.
- **Alpha Vantage:** at midnight UTC (the plan allows 25 requests a day). Keep the list under 25 stocks. If Alpha Vantage only says the requests came too close together, the next update tries again.

The module counts its requests in memory, so a restart of MagicMirror² starts the count afresh, but the source keeps its own count. A second module instance with the same key, another app using the key, or many restarts in one hour (Tiingo) or one day (Alpha Vantage) can use it up.

### "Unknown symbol"

The source does not know the symbol. Check the spelling and the `type`:

- Stocks are US tickers such as `"AAPL"` or `"BRK.B"`, with `type: "stock"`. Tiingo's free plan covers US stocks only.
- Currencies are pairs of the ECB's currencies such as `"EUR/USD"`, with `type: "currency"`.
- With Alpha Vantage, a wrong key can look like this too (see above).

The module asks about an unknown symbol again only after a while (6 hours with Tiingo, the next day with Alpha Vantage, 1 hour for a currency pair), or after a restart.

### "Not available"

Something else went wrong with that symbol, such as an answer the module could not read. The MagicMirror² log has a line with the reason (see [Log lines](#log-lines)). The module tries again at every update.

### Old prices or no connection

- **"Can't reach the price source. Trying again in …"** in place of the list: the module could not reach the price sources before it had any prices. Check the mirror's internet connection; it tries again at every update.
- **"No connection · last prices"** in the footer: the connection was lost after prices had loaded. The last prices stay on screen, and the footer goes back to normal at the first update that gets through.
- **Prices drawn dimmer than the others** are old. Stocks while the market is open: older than 15 minutes (or three updates, if `updateInterval` is longer). Alpha Vantage stocks and stocks while the market is closed: older than 4 days. Currencies: older than 5 days. Usually the source has not sent a newer price yet; if it lasts, look in the log.
- **"Last price …"** in the footer is normal while the market is closed and always with Alpha Vantage, whose free plan gives closing prices only. It says when the shown prices are from.

### "Market open" on a US market holiday

The module knows the US regular session (09:30 to 16:00 New York time, Monday to Friday) but has no holiday calendar. On a market holiday the footer says "Market open" and the prices show as old. Nothing is wrong; it is normal again on the next trading day.

### Log lines

- **The module's helper** logs to MagicMirror²'s own log: the terminal where you started MagicMirror², or `pm2 logs` if you run it with pm2. Its lines contain `MMM-Markets:`, for example `MMM-Markets: Tiingo rejected the key. Check the key in the module's config.` A missing key, a rejected key and a rate limit are logged once, not at every update; restart MagicMirror² to see them again. The log never holds your key.
- **The page** logs to the browser console. The easiest way to see it: open the mirror's address (`http://localhost:8080` on the mirror, or its network address if MagicMirror² accepts other machines) in a desktop browser, press F12 and look at the Console tab for lines about MMM-Markets.

When you ask for help, paste these lines into the issue, with your keys removed from anything else you paste.

## Development

```bash
npm ci
node --run lint
node --run test              # unit tests: no network, no keys
node --run test:integration  # integration tests: the real price sources
```

The unit tests (`test/`) never touch the network; they also replay real answers of the sources, recorded with made-up prices (see [`test/fixtures/`](test/fixtures/README.md)). The integration tests (`test-integration/`) ask the real sources and check the answers' shape and sanity, not exact prices. **They spend real API requests:** up to 12 of your Tiingo key's 50 an hour and one of Alpha Vantage's 25 a day (Frankfurter needs no key). They read `TIINGO_KEY` and `ALPHAVANTAGE_KEY` from the environment, or from a `.env` file in the repository root: copy [`.env.example`](.env.example) to `.env` (it is gitignored) and fill in your own keys. A source whose key is missing is skipped; Frankfurter always runs.

On GitHub, the integration tests run weekly and on demand (the `Integration` workflow), with the keys as repository secrets; they never run for pull requests.

## Support and contributing

- Bugs and questions about this module: [open an issue](https://github.com/KristijanS99/MMM-Markets/issues/new/choose). Remove your keys from anything you paste.
- Security problems: report them privately, as described in [SECURITY.md](SECURITY.md).
- Pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).
- Translations are welcome too: the module ships in English, and adding a language is one file plus one line ([how](CONTRIBUTING.md#translations)).

## License

[MIT](LICENSE)
