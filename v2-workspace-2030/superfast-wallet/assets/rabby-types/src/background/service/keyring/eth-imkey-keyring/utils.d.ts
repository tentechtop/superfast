/**
 * Signs a typed message as per EIP-712 and returns its sha3 hash
 *
 * @param {Object} typedData - Types message data to sign
 * @returns {Buffer} - sha3 hash of the resulting signed message
 */
export declare function signHashHex(typedData: any, useV4?: boolean): string;
