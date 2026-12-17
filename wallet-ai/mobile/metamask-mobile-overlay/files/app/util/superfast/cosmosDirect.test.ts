import { HdKeyring } from '@metamask/eth-hd-keyring';
import { utils } from 'ethers';
import vectors from './__fixtures__/cosmos-direct.json';
import {
  buildSignedDirectTransaction,
  compactDirectSignature,
  CosmosIntent,
  DirectInput,
  prepareDirectDocument,
} from './cosmosDirect';

// Public test phrase only. The expected protobuf and signatures were produced
// independently with the desktop's cosmjs-types and ethers implementations.
const TEST_PHRASE =
  'test test test test test test test test test test test junk';

describe('Cosmos DIRECT preparation', () => {
  let keyring: HdKeyring;
  let account: `0x${string}`;
  beforeAll(async () => {
    keyring = new HdKeyring();
    await keyring.deserialize({
      mnemonic: Array.from(new TextEncoder().encode(TEST_PHRASE)),
      numberOfAccounts: 1,
    });
    [account] = await keyring.getAccounts();
  });

  it.each(vectors.vectors)(
    'matches the desktop codec and raw keyring signature for $intent.kind',
    async ({ intent, expected }) => {
      const prepared = prepareDirectDocument({
        ...vectors.common,
        intent: intent as CosmosIntent,
      });
      expect(utils.hexlify(prepared.body)).toBe(expected.body);
      expect(utils.hexlify(prepared.authInfo)).toBe(expected.authInfo);
      expect(utils.hexlify(prepared.signDoc)).toBe(expected.signDoc);
      expect(prepared.digest).toBe(expected.digest);
      const signature = await keyring.signMessage(
        account,
        prepared.digest as `0x${string}`,
      );
      expect(compactDirectSignature(prepared, signature)).toBe(
        expected.signature,
      );
      const transaction = buildSignedDirectTransaction(prepared, signature);
      expect(utils.hexlify(transaction.bytes)).toBe(expected.txRaw);
      expect(transaction.hash).toBe(expected.txHash);
    },
  );

  it('rejects a public key from a different account, out-of-range sequences and invalid self-delegation', () => {
    const input = {
      ...vectors.common,
      intent: vectors.vectors[0].intent as CosmosIntent,
    };
    expect(() =>
      prepareDirectDocument({
        ...input,
        sender: '0x0000000000000000000000000000000000000001',
      }),
    ).toThrow(/does not match/u);
    expect(() =>
      prepareDirectDocument({ ...input, sequence: '18446744073709551616' }),
    ).toThrow(/range/u);
    expect(() =>
      prepareDirectDocument({
        ...input,
        intent: {
          kind: 'self',
          validator: 'superfastvaloper1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqpdwaw8j',
          amount: '1',
        },
      }),
    ).toThrow();
  });

  it('encodes uint64 boundaries without converting them to JavaScript numbers', () => {
    const prepared = prepareDirectDocument({
      ...vectors.common,
      sequence: vectors.limits.sequence,
      accountNumber: vectors.limits.accountNumber,
      gasLimit: vectors.limits.gasLimit,
      intent: vectors.vectors[0].intent as CosmosIntent,
    });
    expect(utils.hexlify(prepared.authInfo)).toBe(vectors.limits.authInfo);
    expect(utils.hexlify(prepared.signDoc)).toBe(vectors.limits.signDoc);
    expect(prepared.digest).toBe(vectors.limits.digest);
  });

  it('rejects personal_sign and altered documents', async () => {
    const input = {
      ...vectors.common,
      intent: vectors.vectors[0].intent as CosmosIntent,
    } as DirectInput;
    const prepared = prepareDirectDocument(input);
    const personal = await keyring.signPersonalMessage(
      account,
      prepared.digest as `0x${string}`,
    );
    expect(() => compactDirectSignature(prepared, personal)).toThrow(
      /does not match/u,
    );
    const signature = await keyring.signMessage(
      account,
      prepared.digest as `0x${string}`,
    );
    prepared.signDoc[0] ^= 1;
    expect(() => compactDirectSignature(prepared, signature)).toThrow(
      /changed/u,
    );
  });

  it('rejects altered body bytes before constructing TxRaw', async () => {
    const prepared = prepareDirectDocument({
      ...vectors.common,
      intent: vectors.vectors[0].intent as CosmosIntent,
    });
    const signature = await keyring.signMessage(
      account,
      prepared.digest as `0x${string}`,
    );
    prepared.body[0] ^= 1;
    expect(() => buildSignedDirectTransaction(prepared, signature)).toThrow(
      /changed/u,
    );
  });
});
