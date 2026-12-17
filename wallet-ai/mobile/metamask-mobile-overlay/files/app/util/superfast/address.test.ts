import { HdKeyring } from '@metamask/eth-hd-keyring';
import { toEthereumAddress, toSuperfastAddress } from './address';

// Public test vector, never an actual user wallet.
const TEST_PHRASE =
  'test test test test test test test test test test test junk';
const ETH = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
// Obtained independently from superfast-admin/desktop/cosmos/wallets.mjs.
const COSMOS = 'superfast17w0adeg64ky0daxwd2ugyuneellmjgnxgwvln6';

describe('superfast address conversion', () => {
  it('matches the mobile keyring to the desktop wallet derivation', async () => {
    const keyring = new HdKeyring();
    await keyring.deserialize({
      mnemonic: Array.from(new TextEncoder().encode(TEST_PHRASE)),
      numberOfAccounts: 1,
    });
    const [address] = await keyring.getAccounts();
    expect(address.toLowerCase()).toBe(ETH.toLowerCase());
    expect(toSuperfastAddress(address)).toBe(COSMOS);
    expect(toEthereumAddress(COSMOS)).toBe(ETH);
  });

  it('rejects zero, bad checksums, wrong prefixes and malformed bytes', () => {
    expect(() => toSuperfastAddress(`0x${'0'.repeat(40)}`)).toThrow();
    expect(() => toSuperfastAddress('0x1234')).toThrow();
    expect(() =>
      toSuperfastAddress('0xF39Fd6e51aad88F6F4ce6aB8827279cffFb92266'),
    ).toThrow();
    expect(() => toEthereumAddress(`${COSMOS.slice(0, -1)}x`)).toThrow();
    expect(() => toSuperfastAddress(COSMOS, 'superfastvaloper')).toThrow();
  });
});
