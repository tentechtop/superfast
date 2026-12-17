import { Writer } from 'protobufjs/minimal';
import { utils } from 'ethers';
import {
  toEthereumAddress,
  toSuperfastAddress,
  toValidatorAddress,
} from './address';

/**
 * Internal, deterministic DIRECT document preparation only. This module has no
 * key access, network access, confirmation or broadcast capability.
 */
interface AmountIntent {
  amount: string;
}
export type CosmosIntent =
  | ({ kind: 'send'; recipient: string } & AmountIntent)
  | ({
      kind: 'delegate' | 'self' | 'undelegate';
      validator: string;
    } & AmountIntent)
  | { kind: 'rewards'; validator: string }
  | { kind: 'commission' }
  | ({
      kind: 'validator';
      moniker: string;
      consensusPublicKey: string;
      rate: string;
      maxRate: string;
      maxChangeRate: string;
      minSelfDelegation: string;
    } & AmountIntent);

export interface DirectInput {
  chainId: string;
  sender: string;
  publicKey: string;
  sequence: string;
  accountNumber: string;
  timeoutHeight: string;
  fee: string;
  gasLimit: string;
  intent: CosmosIntent;
}

export interface PreparedDirectDocument {
  sender: string;
  chainId: string;
  accountNumber: string;
  body: Uint8Array;
  authInfo: Uint8Array;
  signDoc: Uint8Array;
  digest: string;
}

const U64_MAX = (BigInt(1) << BigInt(64)) - BigInt(1);
const U256_MAX = (BigInt(1) << BigInt(256)) - BigInt(1);
const SCALE = BigInt('1000000000000000000');
const HALF_CURVE_ORDER = BigInt(
  '0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0',
);

function integer(value: string, max: bigint, positive = false): string {
  if (!/^(0|[1-9]\d{0,77})$/u.test(value)) throw new Error('Invalid integer.');
  const parsed = BigInt(value);
  if (parsed > max || (positive && parsed === BigInt(0)))
    throw new Error('Integer is outside the permitted range.');
  return value;
}

function coin(amount: string): Uint8Array {
  return Writer.create()
    .uint32(10)
    .string('asfast')
    .uint32(18)
    .string(amount)
    .finish();
}

function any(type: string, value: Uint8Array): Uint8Array {
  return Writer.create()
    .uint32(10)
    .string(type)
    .uint32(18)
    .bytes(value)
    .finish();
}

function encodeSignDoc(
  body: Uint8Array,
  authInfo: Uint8Array,
  chainId: string,
  accountNumber: string,
): Uint8Array {
  const doc = Writer.create()
    .uint32(10)
    .bytes(body)
    .uint32(18)
    .bytes(authInfo)
    .uint32(26)
    .string(chainId);
  if (accountNumber !== '0') doc.uint32(32).uint64(accountNumber);
  return doc.finish();
}

function message(intent: CosmosIntent, sender: string): Uint8Array {
  const ownValidator = toValidatorAddress(sender);
  let type = '';
  const writer = Writer.create();
  switch (intent.kind) {
    case 'send':
      type = '/cosmos.bank.v1beta1.MsgSend';
      writer
        .uint32(10)
        .string(sender)
        .uint32(18)
        .string(toSuperfastAddress(intent.recipient));
      writer.uint32(26).bytes(coin(integer(intent.amount, U256_MAX, true)));
      break;
    case 'delegate':
    case 'self':
    case 'undelegate': {
      type =
        intent.kind === 'undelegate'
          ? '/cosmos.staking.v1beta1.MsgUndelegate'
          : '/cosmos.staking.v1beta1.MsgDelegate';
      const validator = toSuperfastAddress(
        intent.validator,
        'superfastvaloper',
      );
      if (intent.kind === 'self' && validator !== ownValidator)
        throw new Error('Self delegation must target the sender’s validator.');
      writer.uint32(10).string(sender).uint32(18).string(validator);
      writer.uint32(26).bytes(coin(integer(intent.amount, U256_MAX, true)));
      break;
    }
    case 'rewards':
      type = '/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward';
      writer
        .uint32(10)
        .string(sender)
        .uint32(18)
        .string(toSuperfastAddress(intent.validator, 'superfastvaloper'));
      break;
    case 'commission':
      type = '/cosmos.distribution.v1beta1.MsgWithdrawValidatorCommission';
      writer.uint32(10).string(ownValidator);
      break;
    case 'validator': {
      type = '/cosmos.staking.v1beta1.MsgCreateValidator';
      const moniker = intent.moniker.trim();
      if (!moniker || utils.toUtf8Bytes(moniker).length > 70)
        throw new Error('Invalid validator name.');
      const consensusKey = utils.arrayify(intent.consensusPublicKey);
      if (
        consensusKey.length !== 32 ||
        consensusKey.every((byte) => byte === 0)
      )
        throw new Error('A 32-byte public consensus key is required.');
      const rate = BigInt(integer(intent.rate, SCALE));
      const maxRate = BigInt(integer(intent.maxRate, SCALE));
      const maxChange = BigInt(integer(intent.maxChangeRate, SCALE));
      if (rate > maxRate || maxChange > maxRate)
        throw new Error('Invalid validator commission limits.');
      const amount = integer(intent.amount, U256_MAX, true);
      const minSelf = integer(intent.minSelfDelegation, U256_MAX, true);
      if (BigInt(amount) < BigInt(minSelf))
        throw new Error('Self delegation is below the declared minimum.');
      const description = Writer.create().uint32(10).string(moniker).finish();
      const commission = Writer.create()
        .uint32(10)
        .string(intent.rate)
        .uint32(18)
        .string(intent.maxRate)
        .uint32(26)
        .string(intent.maxChangeRate)
        .finish();
      const key = Writer.create().uint32(10).bytes(consensusKey).finish();
      writer
        .uint32(10)
        .bytes(description)
        .uint32(18)
        .bytes(commission)
        .uint32(26)
        .string(minSelf);
      writer.uint32(34).string(sender).uint32(42).string(ownValidator);
      writer.uint32(50).bytes(any('/cosmos.crypto.ed25519.PubKey', key));
      writer.uint32(58).bytes(coin(amount));
      break;
    }
    default: {
      const exhaustive: never = intent;
      throw new Error(`Unsupported Cosmos message: ${String(exhaustive)}`);
    }
  }
  return any(type, writer.finish());
}

export function prepareDirectDocument(
  input: DirectInput,
): PreparedDirectDocument {
  if (!/^superfast-(?:(?:local|testnet)-)?[1-9]\d{0,14}$/u.test(input.chainId))
    throw new Error('Invalid Cosmos chain ID.');
  const sender = toSuperfastAddress(input.sender);
  const publicKey = utils.arrayify(input.publicKey);
  if (publicKey.length !== 33 || (publicKey[0] !== 2 && publicKey[0] !== 3))
    throw new Error('A compressed Ethereum secp256k1 public key is required.');
  if (toSuperfastAddress(utils.computeAddress(publicKey)) !== sender)
    throw new Error('Public key does not match the sender.');
  const sequence = integer(input.sequence, U64_MAX);
  const accountNumber = integer(input.accountNumber, U64_MAX);
  const timeoutHeight = integer(input.timeoutHeight, U64_MAX, true);
  const fee = integer(input.fee, U256_MAX);
  const gas = integer(input.gasLimit, U64_MAX, true);

  const body = Writer.create()
    .uint32(10)
    .bytes(message(input.intent, sender))
    .uint32(24)
    .uint64(timeoutHeight)
    .finish();
  const encodedPubKey = Writer.create().uint32(10).bytes(publicKey).finish();
  const mode = Writer.create()
    .uint32(10)
    .bytes(Writer.create().uint32(8).int32(1).finish())
    .finish();
  const signer = Writer.create()
    .uint32(10)
    .bytes(any('/cosmos.evm.crypto.v1.ethsecp256k1.PubKey', encodedPubKey))
    .uint32(18)
    .bytes(mode);
  if (sequence !== '0') signer.uint32(24).uint64(sequence);
  const feeWriter = Writer.create()
    .uint32(10)
    .bytes(coin(fee))
    .uint32(16)
    .uint64(gas);
  const authInfo = Writer.create()
    .uint32(10)
    .bytes(signer.finish())
    .uint32(18)
    .bytes(feeWriter.finish())
    .finish();
  const signDoc = encodeSignDoc(body, authInfo, input.chainId, accountNumber);
  return {
    sender,
    chainId: input.chainId,
    accountNumber,
    body,
    authInfo,
    signDoc,
    digest: utils.keccak256(signDoc),
  };
}

/** Validate a keyring signature of this exact digest and return Cosmos r||s. */
export function compactDirectSignature(
  prepared: PreparedDirectDocument,
  signature: string,
): string {
  const digest = utils.keccak256(prepared.signDoc);
  const reconstructed = encodeSignDoc(
    prepared.body,
    prepared.authInfo,
    prepared.chainId,
    prepared.accountNumber,
  );
  if (
    digest !== prepared.digest ||
    utils.hexlify(prepared.signDoc) !== utils.hexlify(reconstructed)
  ) {
    throw new Error('Sign document changed.');
  }
  const parsed = utils.splitSignature(signature);
  if (
    BigInt(parsed.r) === BigInt(0) ||
    BigInt(parsed.s) === BigInt(0) ||
    BigInt(parsed.s) > HALF_CURVE_ORDER
  )
    throw new Error('Invalid secp256k1 signature.');
  if (
    utils.recoverAddress(digest, parsed) !== toEthereumAddress(prepared.sender)
  )
    throw new Error('Signature does not match the sender.');
  return utils.hexConcat([parsed.r, parsed.s]);
}

/** Construct signed TxRaw locally, without sending it to a node. */
export function buildSignedDirectTransaction(
  prepared: PreparedDirectDocument,
  signature: string,
): { bytes: Uint8Array; hash: string } {
  const compact = compactDirectSignature(prepared, signature);
  const bytes = Writer.create()
    .uint32(10)
    .bytes(prepared.body)
    .uint32(18)
    .bytes(prepared.authInfo)
    .uint32(26)
    .bytes(utils.arrayify(compact))
    .finish();
  return { bytes, hash: utils.sha256(bytes).slice(2).toUpperCase() };
}
