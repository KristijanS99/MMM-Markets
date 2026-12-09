/**
 * A fetch for provider tests: answers from a function, records every call,
 * and never touches the network.
 * @param {(url: string, init: object) => {status: number, body: any}} answer The answer for a request.
 * @returns {Function & {calls: {url: string, init: object}[], urls: string[]}} The fetch.
 */
function fakeFetch (answer) {
	const calls = [];
	const fetch = async (url, init = {}) => {
		calls.push({ url, init });
		const { status, body } = answer(url, init);
		return { status, ok: status >= 200 && status < 300, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
	};
	fetch.calls = calls;
	Object.defineProperty(fetch, "urls", { get: () => calls.map((c) => c.url) });
	return fetch;
}

module.exports = { fakeFetch };
