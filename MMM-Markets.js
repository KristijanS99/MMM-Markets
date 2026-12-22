/**
 * MMM-Markets: stocks and currencies with quiet line charts.
 * The module asks its node helper for prices over socket notifications;
 * the helper answers from a provider. All text reaches the page through
 * textContent, never innerHTML.
 */

// The block keeps this file's names out of the global scope, which all modules
// share: a second module with a `const` of the same name would fail to load.
{
	const SVG_NS = "http://www.w3.org/2000/svg";

	/*
	 * The languages in translations/, by MagicMirror²'s language code ("de",
	 * "pt-br", "zh-cn"): a translator adds translations/<code>.json and its code
	 * here (a browser page can't list a folder). Keep "en" first.
	 *
	 * MagicMirror² 2.38 (js/module.js, loadTranslations) lowercases
	 * config.language, loads that language's file and, as the fallback, the
	 * FIRST file getTranslations() names; js/translator.js then looks a key up in
	 * this module's language, the core's language, this module's fallback and the
	 * core's fallback, in that order. So a language not listed here shows English.
	 */
	const LANGUAGES = ["en"];

	Module.register("MMM-Markets", {
		requiresVersion: "2.38.0",

		defaults: {
			layout: "rows",
			colors: "soft",
			symbols: [
				{ symbol: "AAPL", type: "stock" },
				{ symbol: "NVDA", type: "stock" },
				{ symbol: "MSFT", type: "stock" },
				{ symbol: "EUR/USD", type: "currency" },
				{ symbol: "EUR/CZK", type: "currency" }
			],
			updateInterval: 5 * 60 * 1000,
			rotateInterval: 15 * 1000,
			showFooter: true,
			stockProvider: "",
			currencyProvider: "frankfurter",
			tiingoKey: "",
			alphaVantageKey: "",
			provider: "",
			demoState: "live"
		},

		getScripts () {
			return [this.file("lib/markets-core.js")];
		},

		getStyles () {
			return [this.file("css/MMM-Markets.css")];
		},

		getTranslations () {
			return Object.fromEntries(LANGUAGES.map((code) => [code, `translations/${code}.json`]));
		},

		start () {
			Log.info(`Starting module: ${this.name}`);
			this.items = new Map();
			this.loaded = false;
			this.networkError = false;
			this.configError = null;
			this.updatedAt = null;
			this.featured = 0;
			this.symbols = this.normaliseSymbols(this.config.symbols);
			this.lastRequestAt = null;
			this.waiting = false;
			this.startTimers();
		},

		suspend () {
			this.stopTimers();
		},

		resume () {
			// Ask at once only when an update is due.
			const due = this.lastRequestAt === null || Date.now() - this.lastRequestAt >= this.updateInterval();
			this.startTimers(due);
		},

		updateInterval () {
			return Math.max(this.config.updateInterval, 10 * 1000);
		},

		/**
		 * Reads the configured symbols into { symbol, name, type }.
		 * @param {Array<object|string>} list The configured symbols.
		 * @returns {{symbol: string, name?: string, type: string}[]} The symbols.
		 */
		normaliseSymbols (list) {
			return (Array.isArray(list) ? list : [])
				.map((entry) => (typeof entry === "string" ? { symbol: entry } : entry))
				.filter((entry) => entry && typeof entry.symbol === "string" && entry.symbol.trim() !== "")
				.map((entry) => ({ symbol: entry.symbol.trim(), name: entry.name, type: entry.type || "stock" }));
		},

		startTimers (requestNow = true) {
			this.stopTimers();
			if (requestNow) this.request();
			this.updateTimer = setInterval(() => this.request(), this.updateInterval());
			if (this.config.layout === "featured") {
				this.rotateTimer = setInterval(() => this.rotate(), Math.max(this.config.rotateInterval, 2000));
			}
		},

		stopTimers () {
			clearInterval(this.updateTimer);
			clearInterval(this.rotateTimer);
			this.updateTimer = null;
			this.rotateTimer = null;
		},

		/**
		 * Asks the helper for prices, unless the previous request is still
		 * unanswered. A lost answer stops blocking after two update intervals.
		 */
		request () {
			if (this.waiting) return;
			this.waiting = true;
			this.lastRequestAt = Date.now();
			clearTimeout(this.waitTimer);
			this.waitTimer = setTimeout(() => { this.waiting = false; }, 2 * this.updateInterval());
			// The keys have to travel to the helper, which asks the sources; the
			// helper never sends them back and never logs them.
			this.sendSocketNotification("MARKETS_REQUEST", {
				identifier: this.identifier,
				provider: this.config.provider,
				stockProvider: this.config.stockProvider,
				currencyProvider: this.config.currencyProvider,
				tiingoKey: this.config.tiingoKey,
				alphaVantageKey: this.config.alphaVantageKey,
				demoState: this.config.demoState,
				symbols: this.symbols.map(({ symbol, type }) => ({ symbol, type }))
			});
		},

		rotate () {
			const count = this.featuredItems().length;
			if (count < 2) return;
			this.featured = (this.featured + 1) % count;
			this.updateDom(600);
		},

		socketNotificationReceived (notification, payload) {
			if (notification !== "MARKETS_DATA" || !payload || payload.identifier !== this.identifier) return;
			this.waiting = false;
			clearTimeout(this.waitTimer);
			this.configError = payload.configError || null;
			this.networkError = Boolean(payload.networkError);
			// The last good values stay through every failure but an unknown symbol.
			this.items = MarketsCore.mergeItems(this.items, payload.items);
			if (payload.items.some((item) => item.status !== "network")) {
				this.loaded = true;
				this.updatedAt = Date.now();
			}
			this.updateDom(this.loaded ? 0 : 300);
		},

		// ---- Formatting ---------------------------------------------------------

		formatOptions () {
			const mm = globalThis.config || {};
			return { locale: mm.locale || mm.language || "en-GB", hour12: mm.timeFormat === 12 };
		},

		// Names follow the mirror's language: MagicMirror²'s sample config keeps
		// locale "en-US" when only the language is changed.
		nameLanguage () {
			const mm = globalThis.config || {};
			return mm.language || mm.locale || "en";
		},

		view (entry) {
			const item = this.items.get(`${entry.type}:${entry.symbol}`);
			const quote = item && item.status === "ok" ? item.quote : null;
			return {
				symbol: entry.symbol,
				type: entry.type,
				// A pair with no name of its own is named after its currencies, so that
				// its row is as tall as a named stock's.
				name: entry.name || (quote && quote.name) || (entry.type === "currency" ? MarketsCore.pairName(entry.symbol, this.nameLanguage()) : ""),
				status: item ? item.status : "pending",
				source: item ? item.source : undefined,
				quote,
				history: item && item.history ? item.history.map((p) => p.v) : [],
				fullHistory: item && item.history ? item.history : [],
				stale: quote ? MarketsCore.isStale(quote, Date.now(), this.config.updateInterval) : false
			};
		},

		views () {
			return this.symbols.map((entry) => this.view(entry));
		},

		featuredItems () {
			return this.views().filter((v) => v.status === "ok");
		},

		// ---- DOM helpers --------------------------------------------------------

		el (tag, className, text) {
			const node = document.createElement(tag);
			if (className) node.className = className;
			if (text !== undefined && text !== null) node.textContent = String(text);
			return node;
		},

		spark (values, width, height) {
			const path = MarketsCore.sparkline(values, width, height);
			const svg = document.createElementNS(SVG_NS, "svg");
			svg.setAttribute("class", "mkt-spark");
			svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
			svg.setAttribute("width", "100%");
			svg.setAttribute("height", String(height));
			svg.setAttribute("preserveAspectRatio", "none");
			svg.setAttribute("aria-hidden", "true");
			if (path) {
				const area = document.createElementNS(SVG_NS, "path");
				area.setAttribute("class", "mkt-area");
				area.setAttribute("d", path.area);
				const line = document.createElementNS(SVG_NS, "path");
				line.setAttribute("class", "mkt-line");
				line.setAttribute("d", path.line);
				line.setAttribute("vector-effect", "non-scaling-stroke");
				svg.append(area, line);
			}
			return svg;
		},

		price (v) {
			return MarketsCore.formatPrice(v.quote ? v.quote.price : null, { ...this.formatOptions(), type: v.type });
		},

		/**
		 * The class for a change's direction: mkt-up, mkt-down or mkt-flat.
		 * @param {number|null} pct The change in percent.
		 * @returns {string} The class.
		 */
		dirClass (pct) {
			return `mkt-${MarketsCore.direction(pct)}`;
		},

		/**
		 * A change in percent. The arrow is drawn by the CSS; the direction is
		 * also there as a visually hidden word, for screen readers.
		 * @param {object} v The view.
		 * @param {string} [className] An extra class.
		 * @returns {HTMLElement} The element.
		 */
		change (v, className) {
			const pct = v.quote ? v.quote.changePercent : null;
			const dir = MarketsCore.direction(pct);
			const node = this.el("div", `mkt-chg mkt-${dir}${className ? ` ${className}` : ""}`);
			const text = MarketsCore.formatPercent(pct);
			if (dir === "up" || dir === "down") {
				// The space keeps the word apart from the number for screen
				// readers; on screen it collapses into the arrow's.
				node.append(this.el("span", "mkt-sr", this.translate(dir === "up" ? "UP" : "DOWN")), document.createTextNode(` ${text}`));
			} else {
				node.textContent = text;
			}
			return node;
		},

		problemText (v) {
			if (v.status === "unknown") return this.translate("UNKNOWN_SYMBOL");
			if (v.status === "needs-key") return this.translate("NEEDS_KEY");
			if (v.status === "rejected") return this.translate("KEY_REJECTED", { source: v.source || "" });
			if (v.status === "limited") return this.translate("RATE_LIMITED");
			return this.translate("NOT_AVAILABLE");
		},

		// ---- Layouts ------------------------------------------------------------

		getDom () {
			const root = this.el("div", `mmm-markets ${this.config.colors === "mono" ? "mkt-mono" : "mkt-soft"}`);
			let layout = ["rows", "tiles", "featured"].includes(this.config.layout) ? this.config.layout : "rows";
			// With nothing to feature, the symbols are shown as rows, styled as such.
			if (layout === "featured" && this.loaded && this.featuredItems().length === 0) layout = "rows";
			root.classList.add(`mkt-${layout}`);

			if (this.configError) {
				root.append(this.el("div", "mkt-msg", this.configError));
				return root;
			}
			if (this.symbols.length === 0) {
				root.append(this.el("div", "mkt-msg", this.translate("NO_SYMBOLS")));
				return root;
			}
			if (!this.loaded) {
				if (this.networkError) {
					root.append(this.el("div", "mkt-msg", this.retryText()));
				} else {
					root.append(this.skeleton());
				}
				return root;
			}

			const views = this.views();
			if (layout === "tiles") root.append(this.tiles(views));
			else if (layout === "featured") root.append(...this.featuredLayout(views));
			else root.append(...views.map((v) => this.row(v)));

			if (this.config.showFooter) root.append(this.footer(views));
			return root;
		},

		retryText () {
			const minutes = Math.round(this.config.updateInterval / 60000);
			const when = minutes <= 1 ? this.translate("A_MINUTE") : this.translate("MINUTES", { minutes });
			return this.translate("NO_CONNECTION", { when });
		},

		skeleton () {
			const frag = document.createDocumentFragment();
			const count = Math.min(Math.max(this.symbols.length, 1), 3);
			for (let i = 0; i < count; i++) {
				const row = this.el("div", "mkt-row mkt-skel-row");
				const first = this.el("div", "mkt-skel");
				first.style.width = "60%";
				row.append(first, this.el("div", "mkt-skel"), this.el("div", "mkt-skel"), this.el("div", "mkt-skel"));
				frag.append(row);
			}
			const wrap = this.el("div", "mkt-skeleton");
			wrap.append(frag);
			return wrap;
		},

		row (v) {
			const row = this.el("div", "mkt-row");
			const label = this.el("div", "mkt-label");
			const ok = v.status === "ok";
			label.append(this.el("div", `mkt-sym bright${ok ? "" : " mkt-missing"}`, v.symbol));
			const name = ok ? v.name : this.problemText(v);
			if (name) label.append(this.el("div", "mkt-name dimmed", name));
			row.append(label);

			if (!ok) {
				row.classList.add("mkt-problem");
				row.append(this.el("div", "mkt-spark-cell"), this.el("div", "mkt-price light mkt-missing", "–"), this.el("div", "mkt-chg"));
				return row;
			}
			if (v.stale) row.classList.add("mkt-stale");
			const cell = this.el("div", `mkt-spark-cell ${this.dirClass(v.quote.changePercent)}`);
			cell.append(this.spark(v.history, 100, 26));
			row.append(cell, this.el("div", "mkt-price bright light", this.price(v)), this.change(v));
			return row;
		},

		tiles (views) {
			const grid = this.el("div", "mkt-grid");
			for (const v of views) {
				const ok = v.status === "ok";
				const tile = this.el("div", "mkt-tile");
				tile.append(this.el("div", `mkt-sym${ok ? "" : " mkt-missing"}`, v.symbol));
				if (!ok) {
					tile.classList.add("mkt-problem");
					tile.append(this.el("div", "mkt-price light mkt-missing", "–"), this.el("div", "mkt-name dimmed", this.problemText(v)));
					grid.append(tile);
					continue;
				}
				if (v.stale) tile.classList.add("mkt-stale");
				const cell = this.el("div", `mkt-spark-cell ${this.dirClass(v.quote.changePercent)}`);
				cell.append(this.spark(v.history, 100, 30));
				tile.append(this.el("div", "mkt-price bright light", this.price(v)), this.change(v), cell);
				grid.append(tile);
			}
			return grid;
		},

		featuredLayout (views) {
			const ok = views.filter((v) => v.status === "ok");
			// getDom shows rows instead when nothing is ok; this is only a guard.
			if (ok.length === 0) return views.map((v) => this.row(v));
			const index = this.featured % ok.length;
			const main = ok[index];
			const opts = this.formatOptions();

			const top = this.el("div", `mkt-top${main.stale ? " mkt-stale" : ""}`);
			const left = this.el("div");
			left.append(this.el("div", "mkt-sym bright", main.symbol));
			const days = MarketsCore.spanDays(main.fullHistory);
			const period = days > 0 ? this.translate("DAYS", { days }) : "";
			left.append(this.el("div", "mkt-name dimmed", [main.name, period].filter(Boolean).join(" · ")));
			const right = this.el("div");
			right.append(this.el("div", "mkt-price bright light", this.price(main)), this.change(main));
			top.append(left, right);

			const big = this.el("div", `mkt-big ${this.dirClass(main.quote.changePercent)}`);
			big.append(this.spark(main.history, 300, 84));

			const axis = this.el("div", "mkt-axis");
			for (const label of MarketsCore.axisLabels(main.fullHistory, opts)) axis.append(this.el("span", null, label));

			// The others, starting after the featured one.
			const others = views.filter((v) => v !== main);
			const start = others.indexOf(ok[(index + 1) % ok.length]);
			const ordered = start > 0 ? [...others.slice(start), ...others.slice(0, start)] : others;
			const rest = this.el("div", "mkt-rest");
			for (const v of ordered.slice(0, 4)) {
				const line = this.el("div", v.status === "ok" ? (v.stale ? "mkt-stale" : "") : "mkt-problem");
				line.append(this.el("b", null, v.symbol));
				const value = this.el("span");
				value.append(document.createTextNode(`${this.price(v)} `));
				if (v.status === "ok") value.append(this.change(v));
				line.append(value);
				rest.append(line);
			}

			const parts = [top, big, axis];
			if (ordered.length > 0) parts.push(rest);
			if (ok.length > 1) {
				const dots = this.el("div", "mkt-dots");
				ok.forEach((_, i) => dots.append(this.el("i", i === index ? "mkt-on" : "")));
				parts.push(dots);
			}
			return parts;
		},

		footer (views) {
			const opts = this.formatOptions();
			const foot = this.el("div", "mkt-foot");
			const quotes = views.filter((v) => v.quote).map((v) => v.quote);
			const parts = MarketsCore.footerParts(quotes, { networkError: this.networkError, demo: this.config.provider === "demo" });

			let left = "";
			if (parts.left && parts.left.when !== undefined) {
				left = this.translate(parts.left.key, { when: MarketsCore.formatWeekdayTime(parts.left.when, opts) });
			} else if (parts.left) {
				left = this.translate(parts.left.key);
			}

			const time = parts.time.key === "LAST_PRICE"
				? this.translate("LAST_PRICE", { when: MarketsCore.formatWeekdayTime(parts.time.when, opts) })
				: this.translate("UPDATED", { time: MarketsCore.formatTime(this.updatedAt, opts) });
			const right = [
				parts.demo ? this.translate("DEMO") : "",
				parts.credit ? this.translate(parts.credit.key, { sources: parts.credit.sources }) : "",
				time
			].filter(Boolean).join(" · ");

			foot.append(this.el("span", null, left), this.el("span", null, right));
			return foot;
		}
	});
}
