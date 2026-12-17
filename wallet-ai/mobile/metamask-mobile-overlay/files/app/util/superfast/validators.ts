import { toSuperfastAddress, toValidatorAddress } from './address';
import { allPages, formatDecimalAsfast, readRest } from './cosmos';
import {
  formatSfast,
  SuperfastProfile,
  validateProfile,
  verifySuperfastNetwork,
} from './network';

export interface ChainValidator {
  address: string;
  moniker: string;
  status:
    | 'BOND_STATUS_BONDED'
    | 'BOND_STATUS_UNBONDING'
    | 'BOND_STATUS_UNBONDED'
    | 'UNKNOWN';
  jailed: boolean;
  tokens: string;
  commissionPercent: string;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid validator response.');
  return value as Record<string, unknown>;
}

function parseCommissionRate(value: unknown): string {
  if (typeof value !== 'string' || !/^(0|1)(?:\.\d{1,18})?$/u.test(value))
    throw new Error('Invalid commission rate.');
  const [whole, fraction = ''] = value.split('.');
  const scaled = BigInt(whole + fraction.padEnd(18, '0'));
  if (scaled > BigInt('1000000000000000000'))
    throw new Error('Invalid commission rate.');
  return formatSfast(scaled * BigInt(100));
}

export async function readValidators(
  input: SuperfastProfile,
): Promise<ChainValidator[]> {
  const profile = validateProfile(input);
  await verifySuperfastNetwork(profile);
  const values = await allPages(
    `${profile.cosmosRestUrl}/cosmos/staking/v1beta1/validators`,
    'validators',
  );
  const validators = values.map((raw): ChainValidator => {
    const item = record(raw);
    const description = record(item.description);
    const commission = record(record(item.commission).commission_rates);
    if (
      typeof item.operator_address !== 'string' ||
      typeof description.moniker !== 'string' ||
      description.moniker.length > 256 ||
      Array.from(description.moniker).some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      })
    )
      throw new Error('Invalid validator details.');
    if (
      typeof item.tokens !== 'string' ||
      !/^(0|[1-9]\d{0,77})$/u.test(item.tokens)
    )
      throw new Error('Invalid validator tokens.');
    if (typeof item.jailed !== 'boolean')
      throw new Error('Invalid validator status.');
    const status =
      item.status === 'BOND_STATUS_BONDED' ||
      item.status === 'BOND_STATUS_UNBONDING' ||
      item.status === 'BOND_STATUS_UNBONDED'
        ? item.status
        : 'UNKNOWN';
    return {
      address: toSuperfastAddress(item.operator_address, 'superfastvaloper'),
      moniker: description.moniker,
      status,
      jailed: item.jailed,
      tokens: formatSfast(BigInt(item.tokens)),
      commissionPercent: parseCommissionRate(commission.rate),
    };
  });
  if (
    new Set(validators.map((item) => item.address)).size !== validators.length
  ) {
    throw new Error('Duplicate validator address in paginated results.');
  }
  await verifySuperfastNetwork(profile);
  return validators;
}

/** A missing validator or failed query is an error, not a zero commission. */
export async function readOwnCommission(
  input: SuperfastProfile,
  account: string,
): Promise<string> {
  const profile = validateProfile(input);
  const validator = toValidatorAddress(account);
  await verifySuperfastNetwork(profile);
  const response = await readRest(
    `${profile.cosmosRestUrl}/cosmos/distribution/v1beta1/validators/${validator}/commission`,
  );
  const coins = record(response.commission).commission;
  if (!Array.isArray(coins)) throw new Error('Invalid commission response.');
  const matches = coins.map(record).filter((coin) => coin.denom === 'asfast');
  if (matches.length > 1) throw new Error('Duplicate commission denomination.');
  const amount = matches[0]?.amount ?? '0';
  if (typeof amount !== 'string') throw new Error('Invalid commission amount.');
  await verifySuperfastNetwork(profile);
  return formatDecimalAsfast(amount);
}
