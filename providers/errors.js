/**
 * Errors a provider throws. The helper turns them into states the module
 * shows: an unknown symbol, a missing key and a rejected key are shown as
 * such; a network error, a rate limit and any other failure keep the last
 * values. No message ever holds a URL, a header or a key.
 */

class UnknownSymbolError extends Error {
	/**
	 * @param {string} symbol The symbol the provider does not know.
	 */
	constructor (symbol) {
		super(`Unknown symbol: ${symbol}`);
		this.name = "UnknownSymbolError";
		this.code = "UNKNOWN_SYMBOL";
		this.symbol = symbol;
	}
}

class NetworkError extends Error {
	/**
	 * @param {string} message What failed.
	 */
	constructor (message) {
		super(message);
		this.name = "NetworkError";
		this.code = "NETWORK";
	}
}

class RateLimitedError extends Error {
	/**
	 * @param {string} message What the source said.
	 * @param {string} [source] The source's name, such as "Tiingo".
	 */
	constructor (message, source) {
		super(message);
		this.name = "RateLimitedError";
		this.code = "RATE_LIMITED";
		if (source) this.source = source;
	}
}

class MissingKeyError extends Error {
	/**
	 * @param {string} type The symbol type that needs a key ("stock").
	 */
	constructor (type) {
		super(`Prices of type "${type}" need an API key (tiingoKey or alphaVantageKey).`);
		this.name = "MissingKeyError";
		this.code = "NEEDS_KEY";
	}
}

class KeyRejectedError extends Error {
	/**
	 * @param {string} source The source's name, such as "Tiingo".
	 */
	constructor (source) {
		super(`${source} rejected the key.`);
		this.name = "KeyRejectedError";
		this.code = "KEY_REJECTED";
		this.source = source;
	}
}

module.exports = { UnknownSymbolError, NetworkError, RateLimitedError, MissingKeyError, KeyRejectedError };
