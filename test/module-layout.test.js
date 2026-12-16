const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createInstance, walk } = require("./module-harness.js");

/**
 * An instance that has received the given items.
 * @param {object} config Config over the defaults.
 * @param {object[]} items The answer's items.
 * @returns {object} The instance.
 */
function answered (config, items) {
	const m = createInstance(config);
	m.stopTimers();
	clearTimeout(m.waitTimer);
	m.socketNotificationReceived("MARKETS_DATA", { identifier: m.identifier, items });
	return m;
}

const symbols = [{ symbol: "AAPL", type: "stock" }, { symbol: "NVDA", type: "stock" }];

test("featured with no good symbol falls back to styled rows", () => {
	const m = answered({ layout: "featured", symbols }, symbols.map((s) => ({ ...s, status: "unknown" })));
	const root = m.getDom();
	assert.ok(root.classList.contains("mkt-rows"), root.className);
	assert.ok(!root.classList.contains("mkt-featured"), root.className);
	assert.equal(walk(root).filter((n) => n.className === "mkt-row mkt-problem").length, 2);
});

test("featured with a good symbol keeps the featured layout", () => {
	const quote = { symbol: "AAPL", type: "stock", price: 212.44, changePercent: 1.8, time: Date.now(), marketOpen: true };
	const m = answered({ layout: "featured", symbols }, [
		{ symbol: "AAPL", type: "stock", status: "ok", quote, history: [{ t: quote.time, v: quote.price }] },
		{ symbol: "NVDA", type: "stock", status: "unknown" }
	]);
	const root = m.getDom();
	assert.ok(root.classList.contains("mkt-featured"), root.className);
	assert.ok(!root.classList.contains("mkt-rows"), root.className);
});

const en = require("../translations/en.json");
const translate = (key, vars = {}) => en[key].replace(/\{(\w+)\}/g, (_, name) => vars[name]);
const textOf = (n) => (n.children && n.children.length ? n.children.map(textOf).join("") : n.textContent);
const footText = (root) => walk(root).find((n) => n.className === "mkt-foot").children.map(textOf);

test("a stock without a key says it needs one", () => {
	const m = answered({ symbols }, symbols.map((s) => ({ ...s, status: "needs-key" })));
	m.translate = translate;
	const names = walk(m.getDom()).filter((n) => n.className === "mkt-name dimmed").map((n) => n.textContent);
	assert.deepEqual(names, ["Needs an API key", "Needs an API key"]);
});

test("a rejected key names its source", () => {
	const m = answered({ symbols: [symbols[0]] }, [{ ...symbols[0], status: "rejected", source: "Tiingo" }]);
	m.translate = translate;
	const names = walk(m.getDom()).filter((n) => n.className === "mkt-name dimmed").map((n) => n.textContent);
	assert.deepEqual(names, ["Tiingo rejected the key"]);
});

test("a rate-limited stock that never loaded says so", () => {
	const m = answered({ symbols: [symbols[0]] }, [{ ...symbols[0], status: "limited", source: "Tiingo" }]);
	m.translate = translate;
	const names = walk(m.getDom()).filter((n) => n.className === "mkt-name dimmed").map((n) => n.textContent);
	assert.deepEqual(names, ["Rate limit reached"]);
});

test("the footer credits Tiingo and the ECB on one line", () => {
	const time = Date.now();
	const both = [{ symbol: "AAPL", type: "stock" }, { symbol: "EUR/USD", type: "currency" }];
	const m = answered({ symbols: both }, [
		{ symbol: "AAPL", type: "stock", status: "ok", quote: { symbol: "AAPL", type: "stock", price: 200, changePercent: 1, time, marketOpen: true, source: "tiingo" }, history: [] },
		{ symbol: "EUR/USD", type: "currency", status: "ok", quote: { symbol: "EUR/USD", type: "currency", price: 1.1, changePercent: 0.1, time, marketOpen: false, source: "ecb" }, history: [] }
	]);
	m.translate = translate;
	const [left, right] = footText(m.getDom());
	assert.equal(left, "Market open");
	assert.match(right, /^Data: Tiingo, ECB · Updated \d\d:\d\d$/);
});

test("a footer with no priced symbol says no market state", () => {
	const m = answered({ symbols: [{ symbol: "EUR/XXX", type: "currency" }] }, [{ symbol: "EUR/XXX", type: "currency", status: "unknown" }]);
	m.translate = translate;
	const [left, right] = footText(m.getDom());
	assert.equal(left, "");
	assert.match(right, /^Updated/);
});

test("the request carries the provider options", () => {
	const m = createInstance({ tiingoKey: "k", stockProvider: "tiingo" });
	m.stopTimers();
	clearTimeout(m.waitTimer);
	const { payload } = m.sent[0];
	assert.equal(payload.tiingoKey, "k");
	assert.equal(payload.stockProvider, "tiingo");
	assert.equal(payload.currencyProvider, "frankfurter");
	assert.equal(payload.provider, "");
});

// MagicMirror²'s own classes, used on purpose; every other class is the module's.
const MM_CLASSES = new Set(["mmm-markets", "bright", "dimmed", "light"]);
const classesOf = (root) => walk(root).flatMap((n) => [...String(n.className || "").split(/\s+/), ...String((n.attributes && n.attributes.class) || "").split(/\s+/)]).filter(Boolean);

test("every class the module creates is prefixed, in every layout and state", () => {
	const time = Date.now();
	const quote = (symbol, type, changePercent) => ({ symbol, type, price: 100, changePercent, time, marketOpen: true, source: "tiingo" });
	const list = [{ symbol: "AAPL", type: "stock" }, { symbol: "NVDA", type: "stock" }, { symbol: "MSFT", type: "stock" }, { symbol: "NOPE", type: "stock" }];
	const items = [
		{ ...list[0], status: "ok", quote: quote("AAPL", "stock", 1), history: [{ t: time - 86400000, v: 99 }, { t: time, v: 100 }] },
		{ ...list[1], status: "ok", quote: quote("NVDA", "stock", -1), history: [{ t: time - 86400000, v: 101 }, { t: time, v: 100 }] },
		{ ...list[2], status: "ok", quote: quote("MSFT", "stock", 0), history: [] },
		{ ...list[3], status: "unknown" }
	];
	const seen = new Set();
	for (const layout of ["rows", "tiles", "featured"]) {
		for (const colors of ["soft", "mono"]) {
			for (const c of classesOf(answered({ layout, colors, symbols: list }, items).getDom())) seen.add(c);
		}
		const loading = createInstance({ layout, symbols: list });
		loading.stopTimers();
		clearTimeout(loading.waitTimer);
		for (const c of classesOf(loading.getDom())) seen.add(c);
		for (const c of classesOf(answered({ layout, symbols: [] }, []).getDom())) seen.add(c);
	}
	const loose = [...seen].filter((c) => !MM_CLASSES.has(c) && !c.startsWith("mkt-"));
	assert.deepEqual(loose, []);
	for (const c of ["mkt-rows", "mkt-tiles", "mkt-featured", "mkt-mono", "mkt-soft", "mkt-up", "mkt-down", "mkt-flat", "mkt-foot"]) assert.ok(seen.has(c), c);
});

test("the CSS styles only prefixed classes", () => {
	const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "css", "MMM-Markets.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	const classes = new Set(css.match(/\.[a-z][\w-]*/g).map((c) => c.slice(1)));
	const loose = [...classes].filter((c) => !MM_CLASSES.has(c) && !c.startsWith("mkt-"));
	assert.deepEqual(loose, []);
});

test("narrow regions: the rows' chart column shrinks, labels are cut short, the featured list can fall to one column", () => {
	const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "css", "MMM-Markets.css"), "utf8");
	const rule = (selector) => {
		const at = css.indexOf(selector.endsWith("{") ? selector : `${selector} {`);
		assert.ok(at >= 0, selector);
		return css.slice(at, css.indexOf("}", at));
	};
	// The columns' sizes, shared by the rows and their skeleton.
	const columns = rule(".mmm-markets {").match(/--mkt-row-columns:\s*([^;]+);/);
	assert.ok(columns, "--mkt-row-columns");
	// From 15.6 rem up the columns are as wide as ever; between 13.6 and
	// 15.6 rem only the chart shrinks; below that the label, the price and
	// the change shrink together (in proportion to their widths), so nothing
	// sticks out of the row.
	assert.equal(columns[1].replace(/\s+/g, " "), "minmax(min(3.5rem, calc((100% - 2.1rem) * 3.5 / 11.5)), 1fr) minmax(0, 5.2rem) minmax(min(4.4rem, calc((100% - 2.1rem) * 4.4 / 11.5)), 4.4rem) minmax(min(3.6rem, calc((100% - 2.1rem) * 3.6 / 11.5)), 3.6rem)");
	assert.match(rule(".mmm-markets.mkt-rows .mkt-row"), /grid-template-columns: var\(--mkt-row-columns\)/);
	assert.match(rule(".mmm-markets .mkt-skel-row"), /grid-template-columns: var\(--mkt-row-columns\)/);
	assert.match(rule(".mmm-markets.mkt-rows .mkt-sym"), /text-overflow: ellipsis/);
	for (const cell of [".mkt-price", ".mkt-chg"]) {
		assert.match(rule(`.mmm-markets.mkt-rows ${cell}`), /min-width: 0;.*overflow: clip;.*text-overflow: ellipsis/, cell);
	}
	assert.match(rule(".mmm-markets.mkt-rows .mkt-label"), /min-width: 0/);
	assert.match(rule(".mmm-markets.mkt-featured .mkt-rest"), /repeat\(auto-fill, minmax\(8rem, 1fr\)\)/);
	assert.match(rule(".mmm-markets .mkt-foot"), /flex-wrap: wrap/);
});

test("a change says its direction in words for assistive tech, and shows only the arrow", () => {
	const time = Date.now();
	const list = [{ symbol: "AAPL", type: "stock" }, { symbol: "NVDA", type: "stock" }, { symbol: "MSFT", type: "stock" }];
	const quote = (symbol, changePercent) => ({ symbol, type: "stock", price: 100, changePercent, time, marketOpen: true, source: "tiingo" });
	const items = [
		{ ...list[0], status: "ok", quote: quote("AAPL", 1.8), history: [] },
		{ ...list[1], status: "ok", quote: quote("NVDA", -2.4), history: [] },
		{ ...list[2], status: "ok", quote: quote("MSFT", 0), history: [] }
	];
	for (const layout of ["rows", "tiles", "featured"]) {
		const m = answered({ layout, symbols: list }, items);
		m.translate = translate;
		const changes = walk(m.getDom()).filter((n) => /(^| )mkt-chg( |$)/.test(n.className));
		const spoken = changes.map((n) => textOf(n));
		assert.ok(spoken.some((t) => t === "up +1.8%"), `${layout}: ${spoken}`);
		if (layout !== "featured") assert.ok(spoken.some((t) => t === "down −2.4%"), `${layout}: ${spoken}`);
		assert.ok(spoken.some((t) => t === "0.0%"), `${layout}: ${spoken}`);
		for (const n of changes) {
			for (const word of n.children.filter((c) => c.className === "mkt-sr")) assert.ok(["up", "down"].includes(word.textContent));
		}
	}
	const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "css", "MMM-Markets.css"), "utf8");
	assert.match(css, /\.mmm-markets \.mkt-sr \{[^}]*clip-path: inset\(50%\)/);
});
