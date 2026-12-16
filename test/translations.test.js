const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadDefinition } = require("./module-harness.js");
const { translationProblems, registrationProblems, translationFiles } = require("./translation-check.js");

const DIR = path.join(__dirname, "..", "translations");
const en = JSON.parse(fs.readFileSync(path.join(DIR, "en.json"), "utf8"));

/**
 * The module's getTranslations(), as MagicMirror² calls it.
 * @returns {object} Language code to file.
 */
function registered () {
	return loadDefinition().getTranslations();
}

test("English is registered first, so MagicMirror² falls back to it", () => {
	const translations = registered();
	assert.equal(Object.keys(translations)[0], "en");
	assert.equal(translations.en, "translations/en.json");
});

test("a language added to LANGUAGES is registered after English, mapped to its file", () => {
	// Any list, so that the test still works once translators add languages.
	let edited = false;
	const def = loadDefinition(undefined, (code) => {
		return code.replace(/const LANGUAGES = \[[^\]]*\];/, () => {
			edited = true;
			return 'const LANGUAGES = ["en", "pt-br"];';
		});
	});
	assert.ok(edited, "MMM-Markets.js has no `const LANGUAGES = [...];` line to edit");
	// Entries in order: MagicMirror² falls back to the first.
	assert.deepEqual(Object.entries(def.getTranslations()), [["en", "translations/en.json"], ["pt-br", "translations/pt-br.json"]]);
});

test("every language is registered under MagicMirror²'s lowercase code, mapped to its file", () => {
	for (const [code, file] of Object.entries(registered())) {
		assert.match(code, /^[a-z]{2,3}(-[a-z0-9]+)?$/, code);
		assert.equal(file, `translations/${code}.json`);
	}
});

test("the registered languages and the files in translations/ match", () => {
	const codes = Object.keys(registered());
	assert.deepEqual(registrationProblems(codes, translationFiles(DIR)), []);
});

test("every translation has exactly en.json's keys and placeholders", () => {
	for (const code of Object.keys(registered())) {
		const file = path.join(DIR, `${code}.json`);
		const other = JSON.parse(fs.readFileSync(file, "utf8"));
		assert.deepEqual(translationProblems(en, other), [], `${code}.json`);
	}
});

test("en.json has only non-empty texts", () => {
	assert.deepEqual(translationProblems(en, en), []);
	for (const value of Object.values(en)) assert.ok(value.trim().length > 0);
});

// The checks themselves, on made-up translations (never a committed fake language).

test("a missing key is found", () => {
	assert.deepEqual(translationProblems({ A: "a", B: "b" }, { A: "x" }), ["missing key B"]);
});

test("an extra key is found", () => {
	assert.deepEqual(translationProblems({ A: "a" }, { A: "x", C: "c" }), ["extra key C"]);
});

test("a changed, missing or added placeholder is found", () => {
	const base = { T: "Updated {time}" };
	assert.deepEqual(translationProblems(base, { T: "Aktualisiert {zeit}" }), ["placeholders of T: {zeit} instead of {time}"]);
	assert.deepEqual(translationProblems(base, { T: "Aktualisiert" }), ["placeholders of T: none instead of {time}"]);
	assert.deepEqual(translationProblems({ T: "a minute" }, { T: "{n} Minute" }), ["placeholders of T: {n} instead of none"]);
});

test("placeholders may move and repeat, as long as the set is the same", () => {
	assert.deepEqual(translationProblems({ T: "{a} and {b}" }, { T: "{b}, {a}, {a}" }), []);
});

test("a text that is not a non-empty string is found", () => {
	assert.deepEqual(translationProblems({ A: "a", B: "b" }, { A: "", B: 3 }), ["empty or not text: A", "empty or not text: B"]);
});

test("a file that is not a JSON object is found", () => {
	assert.deepEqual(translationProblems({ A: "a" }, ["a"]), ["not an object of texts"]);
	assert.deepEqual(translationProblems({ A: "a" }, null), ["not an object of texts"]);
});

test("an unregistered file and a registered language without a file are found", () => {
	assert.deepEqual(registrationProblems(["en", "de"], ["en", "fr"]), [
		"de is registered but translations/de.json is missing",
		"translations/fr.json is not registered in LANGUAGES"
	]);
});

test("the files in a translations folder are listed by code, other files ignored", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkt-translations-"));
	try {
		for (const name of ["en.json", "pt-br.json", "README.md"]) fs.writeFileSync(path.join(dir, name), "{}");
		assert.deepEqual(translationFiles(dir), ["en", "pt-br"]);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
