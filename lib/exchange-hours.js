/**
 * Exchange hours and wall-clock times in a time zone, computed with
 * `Intl.DateTimeFormat` so that daylight saving time follows the zone's
 * own rules.
 *
 * The US stock market's regular session is 09:30 to 16:00 in New York,
 * Monday to Friday. There is no holiday calendar: on a market holiday the
 * market is shown as open (and its prices as old), and an early close is
 * not known.
 */

const NEW_YORK = "America/New_York";
const OPEN_MINUTES = 9 * 60 + 30;
const CLOSE_MINUTES = 16 * 60;
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const formatters = new Map();

/**
 * A cached formatter for a time zone.
 * @param {string} timeZone An IANA time zone.
 * @returns {Intl.DateTimeFormat} The formatter.
 */
function formatter (timeZone) {
	if (!formatters.has(timeZone)) {
		formatters.set(timeZone, new Intl.DateTimeFormat("en-US", {
			timeZone,
			hourCycle: "h23",
			weekday: "short",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit"
		}));
	}
	return formatters.get(timeZone);
}

/**
 * The wall-clock parts of a moment in a time zone.
 * @param {number} time Epoch milliseconds.
 * @param {string} timeZone An IANA time zone.
 * @returns {{year: number, month: number, day: number, hour: number, minute: number, second: number, weekday: number}} The parts (month 1 to 12, weekday 0 = Sunday).
 */
function zonedParts (time, timeZone) {
	const parts = {};
	for (const { type, value } of formatter(timeZone).formatToParts(new Date(time))) parts[type] = value;
	return {
		year: Number(parts.year),
		month: Number(parts.month),
		day: Number(parts.day),
		hour: Number(parts.hour),
		minute: Number(parts.minute),
		second: Number(parts.second),
		weekday: WEEKDAYS[parts.weekday]
	};
}

/**
 * How far a time zone's wall clock is ahead of UTC at a moment.
 * @param {number} time Epoch milliseconds.
 * @param {string} timeZone An IANA time zone.
 * @returns {number} Milliseconds.
 */
function offsetAt (time, timeZone) {
	const p = zonedParts(time, timeZone);
	const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
	return wall - Math.floor(time / 1000) * 1000;
}

/**
 * The moment a wall-clock time happens in a time zone.
 * @param {{year: number, month: number, day: number}} date The date (month 1 to 12).
 * @param {number} hour The hour.
 * @param {number} minute The minute.
 * @param {string} timeZone An IANA time zone.
 * @returns {number} Epoch milliseconds.
 */
function zonedTime ({ year, month, day }, hour, minute, timeZone) {
	const wall = Date.UTC(year, month - 1, day, hour, minute);
	let time = wall - offsetAt(wall, timeZone);
	// Near a change of offset the first guess can be an hour off.
	const second = wall - offsetAt(time, timeZone);
	if (second !== time) time = second;
	return time;
}

/**
 * Reads "YYYY-MM-DD" (anything after the date is ignored).
 * @param {string} text The date.
 * @returns {{year: number, month: number, day: number}|null} The date, or null.
 */
function parseDate (text) {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || ""));
	if (!match) return null;
	return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/**
 * The date some days after a date, and its weekday.
 * @param {{year: number, month: number, day: number}} date The date.
 * @param {number} days Days to add (may be negative).
 * @returns {{year: number, month: number, day: number, weekday: number}} The date.
 */
function addDays ({ year, month, day }, days) {
	const d = new Date(Date.UTC(year, month - 1, day + days));
	return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

const isWeekday = (weekday) => weekday >= 1 && weekday <= 5;

/**
 * Whether the US stock market's regular session is open.
 * @param {number} time Epoch milliseconds.
 * @returns {boolean} True during 09:30 to 16:00 New York time, Monday to Friday.
 */
function isMarketOpen (time) {
	const p = zonedParts(time, NEW_YORK);
	const minutes = p.hour * 60 + p.minute;
	return isWeekday(p.weekday) && minutes >= OPEN_MINUTES && minutes < CLOSE_MINUTES;
}

/**
 * The next opening of the regular session after a moment.
 * @param {number} time Epoch milliseconds.
 * @returns {number} Epoch milliseconds.
 */
function nextOpen (time) {
	const today = zonedParts(time, NEW_YORK);
	for (let i = 0; i <= 7; i++) {
		const date = addDays(today, i);
		if (!isWeekday(date.weekday)) continue;
		const open = zonedTime(date, 9, 30, NEW_YORK);
		if (open > time) return open;
	}
	throw new Error("No opening within a week.");
}

/**
 * The latest close of the regular session at or before a moment.
 * @param {number} time Epoch milliseconds.
 * @returns {number} Epoch milliseconds.
 */
function lastClose (time) {
	const today = zonedParts(time, NEW_YORK);
	for (let i = 0; i <= 7; i++) {
		const date = addDays(today, -i);
		if (!isWeekday(date.weekday)) continue;
		const close = zonedTime(date, 16, 0, NEW_YORK);
		if (close <= time) return close;
	}
	throw new Error("No close within a week.");
}

/**
 * The market facts a stock quote carries.
 * @param {number} time Epoch milliseconds.
 * @returns {{marketOpen: boolean, nextOpen?: number}} Open now, or the next opening.
 */
function marketState (time) {
	return isMarketOpen(time) ? { marketOpen: true } : { marketOpen: false, nextOpen: nextOpen(time) };
}

/**
 * The close of the regular session on a trading day.
 * @param {string} date "YYYY-MM-DD".
 * @returns {number} Epoch milliseconds, or NaN for a bad date.
 */
function closeOn (date) {
	const d = parseDate(date);
	return d ? zonedTime(d, 16, 0, NEW_YORK) : Number.NaN;
}

module.exports = { NEW_YORK, zonedParts, zonedTime, parseDate, addDays, isMarketOpen, nextOpen, lastClose, marketState, closeOn };
