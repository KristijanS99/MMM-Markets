/**
 * Loads MMM-Markets.js outside MagicMirror² for tests: a stub `Module`, a
 * tiny fake `document`, and timers that go through Node's (so that
 * `mock.timers` applies).
 */

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const MarketsCore = require("../lib/markets-core.js");

/**
 * A minimal DOM node: enough for the module's own DOM helpers.
 * @param {string} tag The tag name.
 * @returns {object} The node.
 */
function node (tag) {
	const n = {
		tag,
		className: "",
		textContent: "",
		children: [],
		style: {},
		attributes: {},
		append (...nodes) { n.children.push(...nodes); },
		setAttribute (name, value) { n.attributes[name] = value; },
		classList: {
			add (name) { n.className = n.className ? `${n.className} ${name}` : name; },
			contains (name) { return n.className.split(/\s+/).includes(name); }
		}
	};
	return n;
}

const fakeDocument = {
	createElement: node,
	createElementNS: (ns, tag) => node(tag),
	createDocumentFragment: () => node("#fragment"),
	createTextNode: (text) => ({ tag: "#text", textContent: text })
};

/**
 * Loads the module's definition.
 * @param {object} [mmConfig] MagicMirror²'s own config (the global `config`).
 * @param {Function} [edit] Changes the module's source before it runs.
 * @returns {object} What the module passes to `Module.register`.
 */
function loadDefinition (mmConfig, edit = (code) => code) {
	let definition;
	const code = edit(fs.readFileSync(path.join(__dirname, "..", "MMM-Markets.js"), "utf8"));
	vm.runInNewContext(code, {
		Module: { register: (name, def) => { definition = def; } },
		Log: { info () {}, error () {} },
		MarketsCore,
		config: mmConfig,
		document: fakeDocument,
		Date: { now: () => Date.now() },
		setTimeout: (...args) => setTimeout(...args),
		clearTimeout: (id) => clearTimeout(id),
		setInterval: (...args) => setInterval(...args),
		clearInterval: (id) => clearInterval(id)
	});
	return definition;
}

/**
 * A started module instance whose socket notifications are recorded.
 * @param {object} [config] Config over the defaults.
 * @param {object} [mmConfig] MagicMirror²'s own config (the global `config`).
 * @returns {object} The instance, with `sent` holding what it sent.
 */
function createInstance (config = {}, mmConfig = undefined) {
	const def = loadDefinition(mmConfig);
	const instance = Object.create(def);
	Object.assign(instance, {
		name: "MMM-Markets",
		identifier: "module_1",
		config: { ...def.defaults, ...config },
		sent: [],
		sendSocketNotification (notification, payload) { instance.sent.push({ notification, payload }); },
		updateDom () {},
		translate: (key) => key,
		file: (name) => name
	});
	instance.start();
	return instance;
}

/**
 * Every node under a node, the node first.
 * @param {object} root The node.
 * @returns {object[]} The nodes.
 */
function walk (root) {
	return [root, ...(root.children || []).flatMap(walk)];
}

module.exports = { createInstance, loadDefinition, walk };
