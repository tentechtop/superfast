/** Exact pure projections over declared, unauthenticated account state. */

import {
  AccountIntentError,
  decodeAccountIntent,
  defaultAccountIntentLimits,
  encodeAccountIntent,
  type AccountIntentErrorCode,
} from './accountIntent';
import {
  accountBytesHex,
  addAmounts,
  amountFitsLE256,
  amountFromLEHex,
  amountIsZero,
  amountToLE256Hex,
  compareAccountU64,
  compareAmounts,
  incrementAccountU64,
  maximumAccountU64,
  multiplyAmountByU64,
  subtractAccountU64,
  subtractAmounts,
  type WideAccountAmount,
} from './accountAmounts';

export interface DeclaredAccountScope {
  readonly networkIDHex: string;
  readonly chainIDLEHex: string;
  readonly genesisHashHex: string;
  readonly rulesDigestHex: string;
  readonly height: string;
}

export interface DeclaredAccount {
  readonly addressHex: string;
  readonly category: number;
  readonly presence: number;
  readonly balanceLEHex: string;
  readonly nextNonce: string;
  readonly generation: string;
}

export interface DeclaredAccountParameters {
  readonly minimumBalanceLEHex: string;
  readonly maxValidSpan: string;
  readonly maxTxUnits: string;
  readonly transferUnits: string;
  readonly closeUnits: string;
  readonly unitPriceLEHex: string;
}

export interface DeclaredAccountGiven {
  readonly scope: DeclaredAccountScope;
  readonly sender: DeclaredAccount;
  readonly recipient: DeclaredAccount;
}

export type DeclaredAccountClass = 'nonexistent' | 'active' | 'closed' | 'insufficient';

export interface DeclaredAccountProjection {
  readonly rawHex: string;
  readonly scope: DeclaredAccountScope;
  readonly parameters: DeclaredAccountParameters;
  readonly senderBefore: DeclaredAccount;
  readonly senderAfter: DeclaredAccount;
  readonly recipientBefore: DeclaredAccount;
  readonly recipientAfter: DeclaredAccount;
  readonly senderClassBefore: DeclaredAccountClass;
  readonly senderClassAfter: DeclaredAccountClass;
  readonly recipientClassBefore: DeclaredAccountClass;
  readonly recipientClassAfter: DeclaredAccountClass;
  readonly unitsCharged: string;
  readonly feeDebitLEHex: string;
  readonly transferredLEHex: string;
  readonly meaning: 'candidate_plan';
  readonly trust: 'unverified_given_state';
  readonly applied: false;
  readonly signatureVerified: false;
}

type HostCode = 'HOST_GIVEN' | 'HOST_SCOPE' | 'HOST_ACCOUNT' | 'HOST_PARAMETERS' | 'HOST_MINIMUM';
export type AccountProjectionErrorCode =
  | HostCode
  | 'PARAMETERS'
  | 'GIVEN_ACCOUNT'
  | 'SCOPE_MISMATCH'
  | 'VALIDITY'
  | 'SELF_CLOSE'
  | 'UNSUPPORTED_SELF_TRANSFER'
  | 'UNSUPPORTED_ZERO_TRANSFER'
  | 'SENDER_NOT_OPEN'
  | 'SENDER_INSUFFICIENT'
  | 'NONCE_EXHAUSTED'
  | 'GENERATION_EXHAUSTED'
  | 'RESOURCE_LIMIT'
  | 'UNIT_PRICE'
  | 'FEE_OVERFLOW'
  | 'MAX_FEE'
  | 'INSUFFICIENT_BALANCE'
  | 'REQUIRES_CLOSE_PATH'
  | 'SENDER_MINIMUM'
  | 'RECIPIENT_OVERFLOW'
  | 'RECIPIENT_MINIMUM'
  | 'UNSUPPORTED_ZERO_CLOSE_CREDIT'
  | 'INTERNAL_CONSERVATION'
  | 'RAW_INTERNAL'
  | `RAW_${AccountIntentErrorCode}`;

export class AccountProjectionError extends Error {
  constructor(readonly code: AccountProjectionErrorCode) {
    super(code);
    this.name = 'AccountProjectionError';
  }
}

const scopeNames = ['networkIDHex', 'chainIDLEHex', 'genesisHashHex', 'rulesDigestHex', 'height'];
const accountNames = [
  'addressHex',
  'category',
  'presence',
  'balanceLEHex',
  'nextNonce',
  'generation',
];
const parameterNames = [
  'minimumBalanceLEHex',
  'maxValidSpan',
  'maxTxUnits',
  'transferUnits',
  'closeUnits',
  'unitPriceLEHex',
];
const rawCodes: readonly AccountIntentErrorCode[] = [
  'LIMIT_CONFIG',
  'HOST_INTENT',
  'HOST_BYTES',
  'VERSION',
  'KIND',
  'LIMIT_OUTPUT',
  'UNUSED_AMOUNT',
  'LIMIT_INPUT',
  'TRUNCATED',
  'DOMAIN',
  'PURPOSE',
  'ENTRY',
  'TRAILING',
];

function fail(code: AccountProjectionErrorCode): never {
  throw new AccountProjectionError(code);
}

function record(input: unknown, names: readonly string[], code: HostCode): Record<string, unknown> {
  try {
    if (typeof input !== 'object' || input === null) throw new Error();
    const prototype = Object.getPrototypeOf(input) as unknown;
    if (prototype !== Object.prototype && prototype !== null) throw new Error();
    const keys = Reflect.ownKeys(input);
    if (
      keys.length !== names.length ||
      keys.some((key) => typeof key !== 'string' || !names.includes(key))
    )
      throw new Error();
    const out: Record<string, unknown> = Object.create(null);
    for (const name of names) {
      const descriptor = Object.getOwnPropertyDescriptor(input, name);
      if (descriptor === undefined || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value'))
        throw new Error();
      out[name] = descriptor.value as unknown;
    }
    return out;
  } catch {
    fail(code);
  }
}

function hex(input: unknown, width: number, code: HostCode): string {
  if (typeof input !== 'string' || input.length !== width || /[^0-9a-f]/.test(input)) fail(code);
  return input;
}

function u64(input: unknown, code: HostCode): string {
  if (
    typeof input !== 'string' ||
    input.length === 0 ||
    input.length > 20 ||
    /[^0-9]/.test(input) ||
    (input.length > 1 && input[0] === '0') ||
    compareAccountU64(input, maximumAccountU64) > 0
  )
    fail(code);
  return input;
}

function byte(input: unknown): number {
  if (typeof input !== 'number' || !Number.isInteger(input) || input < 0 || input > 255)
    fail('HOST_ACCOUNT');
  return input;
}

function scopeCopy(input: unknown): DeclaredAccountScope {
  const f = record(input, scopeNames, 'HOST_SCOPE');
  return Object.freeze({
    networkIDHex: hex(f.networkIDHex, 64, 'HOST_SCOPE'),
    chainIDLEHex: hex(f.chainIDLEHex, 64, 'HOST_SCOPE'),
    genesisHashHex: hex(f.genesisHashHex, 64, 'HOST_SCOPE'),
    rulesDigestHex: hex(f.rulesDigestHex, 64, 'HOST_SCOPE'),
    height: u64(f.height, 'HOST_SCOPE'),
  });
}

function accountCopy(input: unknown): DeclaredAccount {
  const f = record(input, accountNames, 'HOST_ACCOUNT');
  return Object.freeze({
    addressHex: hex(f.addressHex, 40, 'HOST_ACCOUNT'),
    category: byte(f.category),
    presence: byte(f.presence),
    balanceLEHex: hex(f.balanceLEHex, 64, 'HOST_ACCOUNT'),
    nextNonce: u64(f.nextNonce, 'HOST_ACCOUNT'),
    generation: u64(f.generation, 'HOST_ACCOUNT'),
  });
}

function parametersCopy(input: unknown): DeclaredAccountParameters {
  const f = record(input, parameterNames, 'HOST_PARAMETERS');
  return Object.freeze({
    minimumBalanceLEHex: hex(f.minimumBalanceLEHex, 64, 'HOST_PARAMETERS'),
    maxValidSpan: u64(f.maxValidSpan, 'HOST_PARAMETERS'),
    maxTxUnits: u64(f.maxTxUnits, 'HOST_PARAMETERS'),
    transferUnits: u64(f.transferUnits, 'HOST_PARAMETERS'),
    closeUnits: u64(f.closeUnits, 'HOST_PARAMETERS'),
    unitPriceLEHex: hex(f.unitPriceLEHex, 64, 'HOST_PARAMETERS'),
  });
}

function validateParameters(p: DeclaredAccountParameters): void {
  if (
    amountIsZero(amountFromLEHex(p.minimumBalanceLEHex)) ||
    p.maxValidSpan === '0' ||
    p.maxTxUnits === '0' ||
    p.transferUnits === '0' ||
    p.closeUnits === '0' ||
    compareAccountU64(p.transferUnits, p.maxTxUnits) > 0 ||
    compareAccountU64(p.closeUnits, p.maxTxUnits) > 0
  )
    fail('PARAMETERS');
}

function validateAccount(a: DeclaredAccount): void {
  if (a.category !== 0) fail('GIVEN_ACCOUNT');
  const zero = amountIsZero(amountFromLEHex(a.balanceLEHex));
  if (a.presence === 0) {
    if (!zero || a.nextNonce !== '0' || a.generation !== '0') fail('GIVEN_ACCOUNT');
  } else if (a.presence === 1) {
    if (zero) fail('GIVEN_ACCOUNT');
  } else if (a.presence === 2) {
    if (!zero || a.nextNonce === '0' || a.generation === '0') fail('GIVEN_ACCOUNT');
  } else fail('GIVEN_ACCOUNT');
}

function classifyValid(a: DeclaredAccount, minimum: WideAccountAmount): DeclaredAccountClass {
  if (a.presence === 0) return 'nonexistent';
  if (a.presence === 2) return 'closed';
  return compareAmounts(amountFromLEHex(a.balanceLEHex), minimum) >= 0 ? 'active' : 'insufficient';
}

function rawError(error: unknown): never {
  let code: unknown;
  try {
    if (error instanceof AccountIntentError) {
      const descriptor = Object.getOwnPropertyDescriptor(error, 'code');
      if (descriptor !== undefined && Object.hasOwn(descriptor, 'value'))
        code = descriptor.value as unknown;
    }
  } catch {
    fail('RAW_INTERNAL');
  }
  if (typeof code === 'string' && rawCodes.includes(code as AccountIntentErrorCode))
    fail(`RAW_${code as AccountIntentErrorCode}`);
  fail('RAW_INTERNAL');
}

/** Classifies a given declaration only; no class authenticates account history. */
export function classifyDeclaredAccount(
  account: DeclaredAccount,
  minimumBalanceLEHex: string,
): DeclaredAccountClass {
  const minimum = amountFromLEHex(hex(minimumBalanceLEHex, 64, 'HOST_MINIMUM'));
  if (amountIsZero(minimum)) fail('PARAMETERS');
  const own = accountCopy(account);
  validateAccount(own);
  return classifyValid(own, minimum);
}

/** No state mutation, signature, submission, permission or trusted simulation. */
export function calculateDeclaredAccountProjection(
  unsignedBytes: Uint8Array,
  given: DeclaredAccountGiven,
  parameters: DeclaredAccountParameters,
): DeclaredAccountProjection {
  const p = parametersCopy(parameters);
  validateParameters(p);
  let intent: ReturnType<typeof decodeAccountIntent>;
  let rawHex: string;
  try {
    intent = decodeAccountIntent(unsignedBytes, defaultAccountIntentLimits());
    rawHex = accountBytesHex(encodeAccountIntent(intent, defaultAccountIntentLimits()));
  } catch (error) {
    rawError(error);
  }
  const f = record(given, ['scope', 'sender', 'recipient'], 'HOST_GIVEN');
  const scope = scopeCopy(f.scope);
  const sender = accountCopy(f.sender);
  const recipient = accountCopy(f.recipient);
  validateAccount(sender);
  validateAccount(recipient);
  if (
    accountBytesHex(intent.networkID) !== scope.networkIDHex ||
    accountBytesHex(intent.chainIDLE) !== scope.chainIDLEHex ||
    accountBytesHex(intent.genesisHash) !== scope.genesisHashHex ||
    accountBytesHex(intent.rulesDigest) !== scope.rulesDigestHex ||
    accountBytesHex(intent.sender) !== sender.addressHex ||
    intent.generation !== sender.generation ||
    intent.nonce !== sender.nextNonce ||
    accountBytesHex(intent.recipient) !== recipient.addressHex
  )
    fail('SCOPE_MISMATCH');
  if (
    compareAccountU64(intent.validFromHeight, intent.validThroughHeight) > 0 ||
    compareAccountU64(scope.height, intent.validFromHeight) < 0 ||
    compareAccountU64(scope.height, intent.validThroughHeight) > 0 ||
    compareAccountU64(
      subtractAccountU64(intent.validThroughHeight, intent.validFromHeight),
      p.maxValidSpan,
    ) > 0
  )
    fail('VALIDITY');
  const closing = intent.kind === 1;
  if (sender.addressHex === recipient.addressHex)
    fail(closing ? 'SELF_CLOSE' : 'UNSUPPORTED_SELF_TRANSFER');
  const amount = amountFromLEHex(accountBytesHex(intent.amountLE));
  if (!closing && amountIsZero(amount)) fail('UNSUPPORTED_ZERO_TRANSFER');
  if (sender.presence !== 1) fail('SENDER_NOT_OPEN');
  const senderBalance = amountFromLEHex(sender.balanceLEHex);
  const recipientBalance = amountFromLEHex(recipient.balanceLEHex);
  const minimum = amountFromLEHex(p.minimumBalanceLEHex);
  if (!closing && compareAmounts(senderBalance, minimum) < 0) fail('SENDER_INSUFFICIENT');
  if (sender.nextNonce === maximumAccountU64) fail('NONCE_EXHAUSTED');
  if (closing && sender.generation === maximumAccountU64) fail('GENERATION_EXHAUSTED');
  const unitsCharged = closing ? p.closeUnits : p.transferUnits;
  if (
    intent.resourceLimit === '0' ||
    compareAccountU64(intent.resourceLimit, p.maxTxUnits) > 0 ||
    compareAccountU64(unitsCharged, intent.resourceLimit) > 0
  )
    fail('RESOURCE_LIMIT');
  const price = amountFromLEHex(p.unitPriceLEHex);
  if (compareAmounts(price, amountFromLEHex(accountBytesHex(intent.maxUnitFeeLE))) > 0)
    fail('UNIT_PRICE');
  const fee = multiplyAmountByU64(price, unitsCharged);
  if (!amountFitsLE256(fee)) fail('FEE_OVERFLOW');
  if (compareAmounts(fee, amountFromLEHex(accountBytesHex(intent.maxFeeLE))) > 0) fail('MAX_FEE');
  const debit = closing ? fee : addAmounts(fee, amount);
  if (compareAmounts(debit, senderBalance) > 0) fail('INSUFFICIENT_BALANCE');
  let senderAfterBalance = subtractAmounts(senderBalance, debit);
  let transferred = amount;
  if (closing) {
    transferred = senderAfterBalance;
    senderAfterBalance = [0];
  } else {
    if (amountIsZero(senderAfterBalance)) fail('REQUIRES_CLOSE_PATH');
    if (compareAmounts(senderAfterBalance, minimum) < 0) fail('SENDER_MINIMUM');
  }
  const recipientAfterBalance = addAmounts(recipientBalance, transferred);
  if (!amountFitsLE256(recipientAfterBalance)) fail('RECIPIENT_OVERFLOW');
  if (
    !amountIsZero(transferred) &&
    recipient.presence !== 1 &&
    compareAmounts(recipientAfterBalance, minimum) < 0
  )
    fail('RECIPIENT_MINIMUM');
  if (closing && amountIsZero(transferred) && recipient.presence !== 1)
    fail('UNSUPPORTED_ZERO_CLOSE_CREDIT');
  const before = addAmounts(senderBalance, recipientBalance);
  const after = addAmounts(addAmounts(senderAfterBalance, recipientAfterBalance), fee);
  if (compareAmounts(before, after) !== 0) fail('INTERNAL_CONSERVATION');
  const senderAfter: DeclaredAccount = Object.freeze({
    ...sender,
    balanceLEHex: amountToLE256Hex(senderAfterBalance),
    nextNonce: incrementAccountU64(sender.nextNonce),
    presence: closing ? 2 : sender.presence,
    generation: closing ? incrementAccountU64(sender.generation) : sender.generation,
  });
  const recipientAfter: DeclaredAccount = Object.freeze({
    ...recipient,
    balanceLEHex: amountToLE256Hex(recipientAfterBalance),
    presence: amountIsZero(transferred) ? recipient.presence : 1,
  });
  return Object.freeze({
    rawHex,
    scope,
    parameters: p,
    senderBefore: sender,
    senderAfter,
    recipientBefore: recipient,
    recipientAfter,
    senderClassBefore: classifyValid(sender, minimum),
    senderClassAfter: classifyValid(senderAfter, minimum),
    recipientClassBefore: classifyValid(recipient, minimum),
    recipientClassAfter: classifyValid(recipientAfter, minimum),
    unitsCharged,
    feeDebitLEHex: amountToLE256Hex(fee),
    transferredLEHex: amountToLE256Hex(transferred),
    meaning: 'candidate_plan',
    trust: 'unverified_given_state',
    applied: false,
    signatureVerified: false,
  });
}
