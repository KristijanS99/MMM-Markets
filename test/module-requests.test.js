const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createInstance } = require("./module-harness.js");

const interval = 60 * 1000;
const answer = (m, identifier = m.identifier) => m.socketNotificationReceived("MARKETS_DATA", { identifier, items: [] });
const requests = (m) => m.sent.filter((s) => s.notification === "MARKETS_REQUEST").length;

test("no new request while the previous one is unanswered", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
	const m = createInstance({ updateInterval: interval });
	assert.equal(requests(m), 1);
	t.mock.timers.tick(interval);
	assert.equal(requests(m), 1);
	answer(m);
	t.mock.timers.tick(interval);
	assert.equal(requests(m), 2);
	m.stopTimers();
});

test("an answer for another instance does not end the wait", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
	const m = createInstance({ updateInterval: interval });
	answer(m, "module_2");
	t.mock.timers.tick(interval);
	assert.equal(requests(m), 1);
	m.stopTimers();
});

test("a lost answer stops blocking after two update intervals", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
	const m = createInstance({ updateInterval: interval });
	t.mock.timers.tick(interval);
	assert.equal(requests(m), 1);
	t.mock.timers.tick(2 * interval);
	assert.equal(requests(m), 2);
	m.stopTimers();
});

test("resuming soon after a request does not ask again at once", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
	const m = createInstance({ updateInterval: interval });
	answer(m);
	m.suspend();
	t.mock.timers.tick(interval / 2);
	m.resume();
	assert.equal(requests(m), 1);
	t.mock.timers.tick(interval);
	assert.equal(requests(m), 2);
	m.stopTimers();
});

test("resuming after a full interval asks at once", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
	const m = createInstance({ updateInterval: interval });
	answer(m);
	m.suspend();
	t.mock.timers.tick(interval);
	assert.equal(requests(m), 1);
	m.resume();
	assert.equal(requests(m), 2);
	m.stopTimers();
});
