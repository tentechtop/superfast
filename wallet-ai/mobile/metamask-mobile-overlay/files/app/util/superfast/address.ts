import { bech32 } from 'bech32';
import { utils } from 'ethers';

export type SuperfastAddressPrefix = 'superfast' | 'superfastvaloper';

/** Convert representations of the same 20-byte Cosmos EVM address. */
function addressBytes(
  value: string,
  prefix: SuperfastAddressPrefix,
): Uint8Array {
  let bytes: Uint8Array;
  if (prefix === 'superfast' && /^0x/iu.test(value)) {
    // getAddress validates length and mixed-case EIP-55 checksums.
    bytes = utils.arrayify(utils.getAddress(value));
  } else {
    const decoded = bech32.decode(value);
    if (decoded.prefix !== prefix)
      throw new Error('Address prefix is invalid.');
    bytes = Uint8Array.from(bech32.fromWords(decoded.words));
  }
  if (bytes.length !== 20 || bytes.every((byte) => byte === 0)) {
    throw new Error('Address must contain 20 nonzero account bytes.');
  }
  return bytes;
}

export function toSuperfastAddress(
  value: string,
  prefix: SuperfastAddressPrefix = 'superfast',
): string {
  return bech32.encode(prefix, bech32.toWords(addressBytes(value, prefix)));
}

export function toEthereumAddress(value: string): string {
  return utils.getAddress(utils.hexlify(addressBytes(value, 'superfast')));
}

/** The operator representation of the same account bytes, not a new key. */
export function toValidatorAddress(value: string): string {
  return bech32.encode(
    'superfastvaloper',
    bech32.toWords(addressBytes(value, 'superfast')),
  );
}
