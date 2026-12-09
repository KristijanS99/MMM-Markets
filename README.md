# MMM-Markets

A [MagicMirror²](https://magicmirror.builders) module that shows stocks and currencies with quiet line charts, in three layouts.

![Rows, tiles and featured layouts](screenshots/screenshot.png)

> **Status:** early version. Today the module shows **demo data only**: the prices and lines are made up and labelled "Demo data". Real price sources come next (see [Data sources and terms](#data-sources-and-terms)).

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
		symbols: [
			{ symbol: "AAPL", type: "stock" },
			{ symbol: "MSFT", name: "Microsoft", type: "stock" },
			{ symbol: "EUR/USD", type: "currency" }
		]
	}
},
```

| Option | Default | What it does |
| --- | --- | --- |
| `layout` | `"rows"` | `"rows"`: one line per symbol. `"tiles"`: a grid of cards. `"featured"`: one symbol large with a 30-day chart, rotating through the list, the others in a compact list below. |
| `colors` | `"soft"` | `"soft"`: rises in soft green, falls in soft red. `"mono"`: no colour; arrows show the direction and falling lines are dashed. |
| `symbols` | five examples | The list to show. Each entry has `symbol` (a ticker such as `"AAPL"`, or a pair such as `"EUR/USD"`), an optional `name`, and `type`: `"stock"` or `"currency"`. |
| `updateInterval` | `300000` | Milliseconds between price updates. |
| `rotateInterval` | `15000` | Milliseconds each symbol stays in front in the featured layout. |
| `showFooter` | `true` | Shows the market state and the time of the last update. |
| `provider` | `"demo"` | Where prices come from. Only `"demo"` exists today. |
| `demoState` | `"live"` | With the demo provider, the state to show: `"live"`, `"loading"`, `"closed"`, `"stale"`, `"offline"` or `"connection-lost"`. The symbol `UNKNOWN` shows how an unknown symbol looks. |

The options are also described in [`config.schema.json`](config.schema.json).

## Data sources and terms

Version 1 will use only sources whose terms allow this use:

- **Currencies:** [Frankfurter](https://frankfurter.dev), which publishes the European Central Bank's reference rates. No key needed. The rates are daily reference rates, for information only.
- **Stocks:** your own free API key from [Tiingo](https://www.tiingo.com) or [Alpha Vantage](https://www.alphavantage.co). The module will never ship a shared key.

Prices may be delayed or end-of-day. Nothing this module shows is investment advice. MMM-Markets is not affiliated with any data provider.

## Development

```bash
npm ci
node --run lint
node --run test
```

## License

[MIT](LICENSE)
