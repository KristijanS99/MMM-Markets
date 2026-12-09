/**
 * Errors a provider throws. The helper turns them into states the module
 * shows: an unknown symbol is shown as such, a network error keeps the last
 * values and says the source cannot be reached.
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

module.exports = { UnknownSymbolError, NetworkError };
