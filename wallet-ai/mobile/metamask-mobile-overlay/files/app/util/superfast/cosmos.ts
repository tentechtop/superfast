import { toSuperfastAddress } from './address';
import {
  formatSfast,
  SuperfastProfile,
  validateProfile,
  verifySuperfastNetwork,
} from './network';

export interface UnbondingEntry {
  validator: string;
  amount: string;
  completionTime: string;
}

export interface CosmosOverview {
  address: string;
  available: string;
  staked: string;
  unbonding: string;
  rewards: string;
  unbondingTime: string;
  entries: UnbondingEntry[];
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid Cosmos response.');
  }
  return value as Record<string, unknown>;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid Cosmos response list.');
  return value;
}

function uint(value: unknown): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,77})$/u.test(value)) {
    throw new Error('Invalid Cosmos integer.');
  }
  return BigInt(value);
}

export async function readRest(url: string): Promise<Record<string, unknown>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      signal: abort.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok || (response.url && response.url !== url)) {
      throw new Error('Cosmos REST request failed or redirected.');
    }
    if (Number(response.headers.get('content-length')) > 1024 * 1024) {
      throw new Error('Cosmos REST response is too large.');
    }
    const text = await response.text();
    if (text.length > 1024 * 1024)
      throw new Error('Cosmos REST response is too large.');
    return object(JSON.parse(text));
  } finally {
    clearTimeout(timer);
  }
}

export async function allPages(
  base: string,
  field: string,
): Promise<unknown[]> {
  const results: unknown[] = [];
  const seen = new Set<string>();
  let key = '';
  for (let page = 0; page < 20; page++) {
    const suffix = key ? `&pagination.key=${encodeURIComponent(key)}` : '';
    const data = await readRest(`${base}?pagination.limit=100${suffix}`);
    results.push(...array(data[field]));
    const next =
      data.pagination == null ? null : object(data.pagination).next_key;
    if (next == null || next === '') return results;
    if (
      typeof next !== 'string' ||
      next.length > 512 ||
      !/^[A-Za-z0-9+/]+={0,2}$/u.test(next) ||
      seen.has(next)
    ) {
      throw new Error('Invalid Cosmos pagination cursor.');
    }
    seen.add(next);
    key = next;
  }
  throw new Error('Cosmos result has too many pages; totals are unavailable.');
}

/** A DecCoin amount is decimal asfast, so the result may contain fractional asfast. */
export function formatDecimalAsfast(value: string): string {
  if (!/^(0|[1-9]\d{0,77})(?:\.\d{1,18})?$/u.test(value)) {
    throw new Error('Invalid Cosmos decimal amount.');
  }
  const [whole, fraction = ''] = value.split('.');
  const digits = (whole + fraction.padEnd(18, '0')).padStart(37, '0');
  const remainder = digits.slice(-36).replace(/0+$/u, '');
  return `${digits.slice(0, -36)}${remainder ? `.${remainder}` : ''}`;
}

/** Queries public chain state only; callers must discard results after a context change. */
export async function readCosmosOverview(
  input: SuperfastProfile,
  account: string,
): Promise<CosmosOverview> {
  const profile = validateProfile(input);
  const address = toSuperfastAddress(account);
  await verifySuperfastNetwork(profile);
  const root = profile.cosmosRestUrl;
  const [balance, delegations, unbondings, rewards, stakingParams] =
    await Promise.all([
      readRest(
        `${root}/cosmos/bank/v1beta1/spendable_balances/${address}/by_denom?denom=asfast`,
      ),
      allPages(
        `${root}/cosmos/staking/v1beta1/delegations/${address}`,
        'delegation_responses',
      ),
      allPages(
        `${root}/cosmos/staking/v1beta1/delegators/${address}/unbonding_delegations`,
        'unbonding_responses',
      ),
      readRest(
        `${root}/cosmos/distribution/v1beta1/delegators/${address}/rewards`,
      ),
      readRest(`${root}/cosmos/staking/v1beta1/params`),
    ]);
  const coin = object(balance.balance);
  if (coin.denom !== 'asfast')
    throw new Error('Unexpected balance denomination.');
  const staked = delegations.reduce<bigint>((sum, item) => {
    const amount = object(object(item).balance);
    if (amount.denom !== 'asfast')
      throw new Error('Unexpected delegation denomination.');
    return sum + uint(amount.amount);
  }, BigInt(0));
  const entries: UnbondingEntry[] = [];
  let unbonding = BigInt(0);
  for (const row of unbondings) {
    const item = object(row);
    const validator = toSuperfastAddress(
      String(item.validator_address),
      'superfastvaloper',
    );
    for (const entry of array(item.entries)) {
      const detail = object(entry);
      const amount = uint(detail.balance);
      if (
        typeof detail.completion_time !== 'string' ||
        Number.isNaN(Date.parse(detail.completion_time))
      ) {
        throw new Error('Invalid unbonding completion time.');
      }
      unbonding += amount;
      entries.push({
        validator,
        amount: formatSfast(amount),
        completionTime: detail.completion_time,
      });
    }
  }
  const rewardCoins = array(rewards.total)
    .map(object)
    .filter((item) => item.denom === 'asfast');
  if (rewardCoins.length > 1) throw new Error('Duplicate reward denomination.');
  const rewardAmount = rewardCoins[0]?.amount ?? '0';
  if (typeof rewardAmount !== 'string')
    throw new Error('Invalid reward amount.');
  const unbondingTime = object(stakingParams.params).unbonding_time;
  if (
    typeof unbondingTime !== 'string' ||
    !/^\d+(?:\.\d+)?s$/u.test(unbondingTime)
  ) {
    throw new Error('Invalid staking unbonding parameter.');
  }
  await verifySuperfastNetwork(profile);
  return {
    address,
    available: formatSfast(uint(coin.amount)),
    staked: formatSfast(staked),
    unbonding: formatSfast(unbonding),
    rewards: formatDecimalAsfast(rewardAmount),
    unbondingTime,
    entries,
  };
}
