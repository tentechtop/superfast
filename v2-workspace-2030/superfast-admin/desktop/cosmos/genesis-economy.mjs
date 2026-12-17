import { AUTHORITY } from "./governance.mjs";
import { sfastUnits, walletAddress } from "./transactions.mjs";
import { createHash } from "node:crypto";
import { toBech32 } from "@cosmjs/encoding";

export const GENESIS_FUNDS = Object.freeze([
  "community", "airdrop", "ecosystem", "network", "team", "founder", "operations", "liquidity",
]);
const DENOM = "asfast", OPERATIONS_GAS = 10n * 10n ** 18n;
const MODULE_NAMES = ["fee_collector", "distribution", "evm", "bonded_tokens_pool", "not_bonded_tokens_pool", "economy",
  ...GENESIS_FUNDS.map((fund) => `superfast_treasury_${fund}`)];
const MODULE_ADDRESSES = new Set(MODULE_NAMES.map((name) => toBech32("superfast", createHash("sha256").update(name).digest().subarray(0, 20))));
export function isGenesisWallet(address) {
  try { return walletAddress(address) === address && !MODULE_ADDRESSES.has(address); }
  catch { return false; }
}
function parseGenesis(text) {
  return JSON.parse(text, (_key, value) => {
    if (typeof value === "number" && !Number.isSafeInteger(value))
      throw new Error("创世文件包含无法精确处理的数字。");
    return value;
  });
}

// Only rewrites an empty, freshly initialized local genesis. Account grants
// and validator stakes are separate steps that must also balance the budgets.
export function customEconomyGenesis(genesisText, input) {
  if (typeof genesisText !== "string" || Buffer.byteLength(genesisText) > 8_000_000)
    throw new Error("新创世文件无效。");
  const doc = parseGenesis(genesisText);
  const state = doc.app_state, policy = state?.economy, bank = state?.bank, auth = state?.auth;
  if (!policy?.enabled || policy.policy_version || policy.authority !== AUTHORITY ||
      policy.clock?.last_height !== 0 || policy.clock?.last_millis !== policy.genesis_millis ||
      policy.bootstrap?.length || policy.governors?.length || policy.threshold ||
      !Array.isArray(policy.funds) || policy.funds.length !== GENESIS_FUNDS.length ||
      !Array.isArray(bank?.balances) || !Array.isArray(auth?.accounts) ||
      !Array.isArray(state.genutil?.gen_txs) || state.genutil.gen_txs.length)
    throw new Error("只能设置尚未分配验证者的新创世文件。");
  if (!input || !Array.isArray(input.budgets) || input.budgets.length !== GENESIS_FUNDS.length)
    throw new Error("请填写全部八类用途预算。");
  const initial = BigInt(sfastUnits(input.initialSupply));
  if (initial <= 0n || initial.toString().length > 59)
    throw new Error("初始发行量必须为正，且不超过 59 位最小单位。");
  const budgets = new Map();
  for (const entry of input.budgets) {
    if (!entry || !GENESIS_FUNDS.includes(entry.name) || budgets.has(entry.name))
      throw new Error("用途预算的类别无效或重复。");
    budgets.set(entry.name, BigInt(sfastUnits(entry.amount)));
  }
  if ([...budgets.values()].reduce((sum, amount) => sum + amount, 0n) !== initial)
    throw new Error("八类用途预算合计必须等于初始发行量。");
  if (budgets.get("operations") < OPERATIONS_GAS)
    throw new Error("运营预算需至少保留 10 SFAST 用于原创世账户手续费。");
  const moduleAddresses = new Map();
  for (const account of auth.accounts) {
    const prefix = "superfast_treasury_";
    if (account["@type"] === "/cosmos.auth.v1beta1.ModuleAccount" && account.name?.startsWith(prefix)) {
      const name = account.name.slice(prefix.length);
      if (!GENESIS_FUNDS.includes(name) || moduleAddresses.has(name) || !account.base_account?.address)
        throw new Error("新创世预算账户无效。");
      moduleAddresses.set(name, account.base_account.address);
    }
  }
  if (moduleAddresses.size !== GENESIS_FUNDS.length ||
      new Set([AUTHORITY, ...moduleAddresses.values()]).size !== GENESIS_FUNDS.length + 1 ||
      bank.balances.length !== GENESIS_FUNDS.length + 1 ||
      new Set(bank.balances.map((b) => b.address)).size !== GENESIS_FUNDS.length + 1 ||
      bank.balances.some((b) => ![AUTHORITY, ...moduleAddresses.values()].includes(b.address)))
    throw new Error("新创世余额包含未知账户，请重新初始化。");
  const authorityBalance = bank.balances.find((b) => b.address === AUTHORITY);
  if (authorityBalance?.coins?.length !== 1 || authorityBalance.coins[0].denom !== DENOM ||
      authorityBalance.coins[0].amount !== String(OPERATIONS_GAS))
    throw new Error("原创世账户手续费余额不符合规则。");
  policy.policy_version = 1;
  policy.initial_supply = String(initial);
  policy.clock.year_base = String(initial);
  policy.funds = GENESIS_FUNDS.map((name, i) => {
    if (policy.funds[i]?.name !== name || policy.funds[i].beneficiary || policy.funds[i].nonce !== 0)
      throw new Error("新创世预算顺序或权限不符合规则。");
    return { name, allocation: String(budgets.get(name)), spent: name === "operations" ? String(OPERATIONS_GAS) : "0", nonce: 0 };
  });
  bank.balances = [authorityBalance];
  for (const fund of policy.funds) {
    const remaining = BigInt(fund.allocation) - BigInt(fund.spent);
    if (remaining) bank.balances.push({ address: moduleAddresses.get(fund.name), coins: [{ denom: DENOM, amount: String(remaining) }] });
  }
  bank.supply = [{ denom: DENOM, amount: String(initial) }];
  return JSON.stringify(doc, null, 2) + "\n";
}

// Genesis grants are explicit prelaunch allocations from unlocked budgets.
// Existing validator bootstrap balances are accumulated, never replaced.
export function applyGenesisGrants(genesisText, entries) {
  if (typeof genesisText !== "string" || Buffer.byteLength(genesisText) > 8_000_000 ||
      !Array.isArray(entries) || entries.length > 256)
    throw new Error("初始账户分配无效。");
  const doc = parseGenesis(genesisText), state = doc.app_state, policy = state?.economy,
    bank = state?.bank, auth = state?.auth;
  if (policy?.policy_version !== 1 || policy.authority !== AUTHORITY || policy.genesis_grants?.length ||
      !Array.isArray(policy.funds) || !Array.isArray(bank?.balances) || !Array.isArray(auth?.accounts) ||
      !Array.isArray(state.genutil?.gen_txs) || state.genutil.gen_txs.length)
    throw new Error("只能在新的自定义创世计划中分配初始余额。");
  const forbidden = new Set(MODULE_ADDRESSES);
  const fundAddress = new Map();
  for (const account of auth.accounts) {
    if (account["@type"] === "/cosmos.auth.v1beta1.ModuleAccount" && account.name?.startsWith("superfast_treasury_")) {
      const name = account.name.slice("superfast_treasury_".length);
      if (!GENESIS_FUNDS.includes(name) || fundAddress.has(name) || !account.base_account?.address)
        throw new Error("用途预算账户无效。");
      fundAddress.set(name, account.base_account.address);
      forbidden.add(account.base_account.address);
    }
  }
  if (fundAddress.size !== GENESIS_FUNDS.length) throw new Error("用途预算账户不完整。");
  if (new Set(bank.balances.map((b) => b.address)).size !== bank.balances.length)
    throw new Error("创世余额账户重复。");
  const seen = new Set(), grants = [];
  for (const entry of entries) {
    const fund = policy.funds.find((f) => f.name === entry?.fund);
    if (!fund || ["team", "founder"].includes(entry.fund))
      throw new Error("初始余额须来自未锁仓的预算；团队与创始人预算仍按锁仓规则领取。");
    const recipient = walletAddress(String(entry.account || "").trim());
    const amount = BigInt(sfastUnits(entry.amount));
    const identity = `${entry.fund}/${recipient}`;
    if (amount <= 0n || forbidden.has(recipient) || seen.has(identity))
      throw new Error("初始余额地址、金额无效或在同一预算中重复。");
    seen.add(identity);
    const address = fundAddress.get(entry.fund), escrow = bank.balances.find((b) => b.address === address);
    const remaining = BigInt(escrow?.coins?.find((c) => c.denom === DENOM)?.amount || "0");
    if (amount > remaining) throw new Error(`${entry.fund} 预算余额不足。`);
    fund.spent = String(BigInt(fund.spent) + amount);
    if (amount === remaining) bank.balances = bank.balances.filter((b) => b !== escrow);
    else escrow.coins = [{ denom: DENOM, amount: String(remaining - amount) }];
    let balance = bank.balances.find((b) => b.address === recipient);
    if (!balance) { balance = { address: recipient, coins: [] }; bank.balances.push(balance); }
    const previous = BigInt(balance.coins.find((c) => c.denom === DENOM)?.amount || "0");
    balance.coins = [{ denom: DENOM, amount: String(previous + amount) }];
    if (!auth.accounts.some((a) => (a.address || a.base_account?.address) === recipient))
      auth.accounts.push({ "@type": "/cosmos.auth.v1beta1.BaseAccount", address: recipient, pub_key: null, account_number: "0", sequence: "0" });
    grants.push({ fund: entry.fund, account: recipient, amount: String(amount) });
  }
  if (grants.length) policy.genesis_grants = grants;
  return JSON.stringify(doc, null, 2) + "\n";
}
