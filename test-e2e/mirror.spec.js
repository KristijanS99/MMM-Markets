/**
 * This module in a real MagicMirror², in Chromium: no console errors, no
 * failed requests, every layout shows its symbols and looks like its
 * reference image in test-e2e/screenshots/.
 *
 * Determinism: the demo provider's numbers depend only on the symbol, the
 * browser's clock is fixed (the footer's "Updated" time), the time zone is
 * UTC, and the featured layout does not rotate (test-e2e/config.js). The
 * history's dates come from MagicMirror²'s server, whose clock is not
 * fixed, so the featured chart's date axis is masked.
 */
const { test, expect } = require("@playwright/test");

const NOW = new Date("2026-01-05T12:00:00Z");
const DEFAULT_SYMBOLS = ["AAPL", "NVDA", "MSFT", "EUR/USD", "EUR/CZK"];
const TILE_SYMBOLS = ["AAPL", "NVDA", "MSFT", "SAP", "EUR/USD", "EUR/CZK"];

let problems;

test.beforeEach(async ({ page }) => {
	problems = [];
	page.on("console", (message) => {
		if (message.type() === "error") problems.push(`console error: ${message.text()}`);
	});
	page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
	page.on("requestfailed", (request) => problems.push(`failed request: ${request.url()} (${request.failure()?.errorText})`));
	page.on("response", (response) => {
		if (response.status() >= 400) problems.push(`failed request: ${response.url()} (HTTP ${response.status()})`);
	});

	await page.clock.setFixedTime(NOW);
	await page.goto("/");
	// Every instance has its prices (no skeleton left), and the fonts are in.
	await expect(page.locator(".mmm-markets.mkt-rows .mkt-row:not(.mkt-skel-row)")).toHaveCount(DEFAULT_SYMBOLS.length);
	await expect(page.locator(".mmm-markets.mkt-tiles .mkt-tile")).toHaveCount(TILE_SYMBOLS.length);
	await expect(page.locator(".mmm-markets.mkt-featured .mkt-top")).toHaveCount(1);
	await page.evaluate(() => document.fonts.ready);
});

test.afterEach(() => {
	expect(problems, "no console errors and no failed requests").toEqual([]);
});

test("rows", async ({ page }) => {
	const module = page.locator(".mmm-markets.mkt-rows");
	await expect(module.locator(".mkt-sym")).toHaveText(DEFAULT_SYMBOLS);
	await expect(module.locator(".mkt-spark path.mkt-line")).toHaveCount(DEFAULT_SYMBOLS.length);
	await expect(module.locator(".mkt-problem")).toHaveCount(0);
	await expect(module.locator(".mkt-foot")).toHaveText(/Market open.*Demo data · Updated 12:00/);
	await expect(module).toHaveScreenshot("rows.png");
});

test("tiles", async ({ page }) => {
	const module = page.locator(".mmm-markets.mkt-tiles");
	await expect(module.locator(".mkt-sym")).toHaveText(TILE_SYMBOLS);
	await expect(module.locator(".mkt-spark path.mkt-line")).toHaveCount(TILE_SYMBOLS.length);
	await expect(module.locator(".mkt-problem")).toHaveCount(0);
	await expect(module).toHaveScreenshot("tiles.png");
});

test("featured", async ({ page }) => {
	const module = page.locator(".mmm-markets.mkt-featured");
	// The first symbol in front, the four others below, one dot each.
	await expect(module.locator(".mkt-top .mkt-sym")).toHaveText(DEFAULT_SYMBOLS[0]);
	await expect(module.locator(".mkt-top .mkt-name")).toHaveText("Apple · 30 days");
	await expect(module.locator(".mkt-rest b")).toHaveText(DEFAULT_SYMBOLS.slice(1));
	await expect(module.locator(".mkt-big .mkt-spark path.mkt-line")).toHaveCount(1);
	await expect(module.locator(".mkt-axis span")).toHaveCount(3);
	await expect(module.locator(".mkt-dots i")).toHaveCount(DEFAULT_SYMBOLS.length);
	await expect(module).toHaveScreenshot("featured.png", { mask: [module.locator(".mkt-axis")] });
});
