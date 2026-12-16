/**
 * Compares new recordings with the committed ones, by shape only:
 *
 *   node --run fixtures:check -- <new-dir>
 *
 * For every committed recording (test/fixtures/<source>/<name>.json) that
 * was recorded again, the status, the content's media type and the body's
 * shape (object keys, value types, array element shapes) must match. Values
 * (prices, dates) never count. A source that was not recorded again (its
 * key was missing) is reported and not compared, and fails the check when
 * the CI variable is set. An Alpha Vantage rate-limit answer is a warning,
 * not compared. Exits with 1 on any difference.
 */

const { existsSync, readdirSync, readFileSync } = require("node:fs");
const path = require("node:path");
const { mediaType, shapeOf, shapeDifferences } = require("./fixtures.js");

const COMMITTED = path.join(__dirname, "..", "test", "fixtures");

/**
 * The recordings in a folder, by "source/name.json".
 * @param {string} dir The folder.
 * @returns {string[]} Relative paths.
 */
const recordingsIn = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".json")).map((f) => f.split(path.sep).join("/")).sort() : []);
const read = (dir, file) => JSON.parse(readFileSync(path.join(dir, file), "utf8"));
const bodyShape = (rec) => ("bodyText" in rec ? "text" : shapeOf(rec.body));

/**
 * How a new recording differs from the committed one.
 * @param {object} before The committed recording.
 * @param {object} after The new recording.
 * @returns {string[]} The differences.
 */
function differences (before, after) {
	const out = [];
	if (before.status !== after.status) out.push(`status ${before.status} became ${after.status}`);
	const [b, a] = [mediaType(before.headers["content-type"]), mediaType(after.headers["content-type"])];
	if (b !== a) out.push(`content type ${b || "(none)"} became ${a || "(none)"}`);
	out.push(...shapeDifferences(bodyShape(before), bodyShape(after)));
	return out;
}

/**
 * Whether a recording is Alpha Vantage refusing for too many requests (a
 * 200 with "Note" or "Information"), which the demo key can meet on shared
 * addresses such as GitHub's runners.
 * @param {object} rec A recording.
 * @returns {boolean} True when it is.
 */
const rateLimited = (rec) => rec.source === "alphavantage" && Boolean(rec.body) && typeof rec.body === "object" && ("Note" in rec.body || "Information" in rec.body);

/**
 * Compares a folder of new recordings with the committed ones.
 * @param {string} fresh The new recordings' folder.
 * @param {string} [committed] The committed recordings' folder.
 * @param {{ci?: boolean}} [options] In CI, a recording that was not made again (a missing key) fails the check.
 * @returns {{lines: string[], warnings: string[], skipped: string[], changed: boolean, failed: boolean}} A report.
 */
function check (fresh, committed = COMMITTED, { ci = false } = {}) {
	const lines = [];
	const warnings = [];
	const skipped = [];
	let changed = false;
	const newFiles = new Set(recordingsIn(fresh));
	for (const file of recordingsIn(committed)) {
		if (!newFiles.has(file)) {
			skipped.push(file);
			lines.push(`${file}: not recorded again, not compared`);
			continue;
		}
		newFiles.delete(file);
		const after = read(fresh, file);
		if (rateLimited(after)) {
			const warning = `${file}: rate limited, not compared`;
			warnings.push(warning);
			// GitHub Actions shows this line as a warning on the run.
			lines.push(`::warning::${warning}`);
			continue;
		}
		const diff = differences(read(committed, file), after);
		changed ||= diff.length > 0;
		lines.push(diff.length ? `${file}: CHANGED\n${diff.map((d) => `  ${d}`).join("\n")}` : `${file}: same shape`);
	}
	for (const file of newFiles) {
		changed = true;
		lines.push(`${file}: CHANGED\n  a new recording with no committed one`);
	}
	return { lines, warnings, skipped, changed, failed: changed || (ci && skipped.length > 0) };
}

if (require.main === module) {
	const fresh = process.argv[2];
	if (!fresh) {
		process.stderr.write("Usage: node --run fixtures:check -- <folder of new recordings>\n");
		process.exit(2);
	}
	const { lines, changed, skipped, failed } = check(path.resolve(fresh), COMMITTED, { ci: Boolean(process.env.CI) });
	process.stdout.write(`${lines.join("\n")}\n`);
	if (changed) process.stdout.write("\nThe services' answers changed shape. Check the providers against the new recordings, then refresh test/fixtures (see test/fixtures/README.md).\n");
	if (process.env.CI && skipped.length) process.stdout.write("\nIn CI every source must be recorded again: is a key missing from the repository's secrets?\n");
	if (failed) process.exitCode = 1;
}

module.exports = { check };
