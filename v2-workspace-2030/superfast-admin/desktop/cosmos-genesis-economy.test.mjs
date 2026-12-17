import test from "node:test";
import assert from "node:assert/strict";
import { toBech32 } from "@cosmjs/encoding";
import { AUTHORITY } from "./cosmos/governance.mjs";
import { applyGenesisGrants, customEconomyGenesis, GENESIS_FUNDS } from "./cosmos/genesis-economy.mjs";

function fixture() {
  const accounts = GENESIS_FUNDS.map((name, i) => ({
    "@type": "/cosmos.auth.v1beta1.ModuleAccount",
    name: `superfast_treasury_${name}`,
    base_account: { address: toBech32("superfast", new Uint8Array(20).fill(i + 1)) },
  }));
  const policy = { enabled: true, genesis_millis: 1234, authority: AUTHORITY,
    clock: { last_height: 0, last_millis: 1234, year_base: "100", released: "0", buckets: [] },
    funds: GENESIS_FUNDS.map((name) => ({ name, allocation: "0", spent: "0", nonce: 0 })) };
  return JSON.stringify({ app_state: { economy: policy, genutil: { gen_txs: [] }, auth: { accounts },
    bank: { balances: [{ address: AUTHORITY, coins: [{ denom: "asfast", amount: "10000000000000000000" }] },
      ...accounts.map((a) => ({ address: a.base_account.address, coins: [] }))], supply: [] } } });
}
test("custom genesis budgets use exact 18-place integers and preserve the authority", () => {
  const values = ["9007199254740993.000000000000000001", "0", "1", "100", "2", "3", "10", "4"];
  const input = { initialSupply: "9007199254741113.000000000000000001", budgets: GENESIS_FUNDS.map((name, i) => ({ name, amount: values[i] })) };
  const doc = JSON.parse(customEconomyGenesis(fixture(), input));
  const policy = doc.app_state.economy;
  assert.equal(policy.policy_version, 1);
  assert.equal(policy.authority, AUTHORITY);
  assert.equal(policy.initial_supply, "9007199254741113000000000000000001");
  assert.equal(policy.clock.year_base, policy.initial_supply);
  assert.equal(policy.funds[0].allocation, "9007199254740993000000000000000001");
  assert.equal(policy.funds[6].spent, "10000000000000000000");
  assert.equal(doc.app_state.bank.supply[0].amount, policy.initial_supply);
  const total = doc.app_state.bank.balances.reduce((sum, balance) => sum + BigInt(balance.coins[0].amount), 0n);
  assert.equal(total, BigInt(policy.initial_supply));
  assert.equal(doc.app_state.bank.balances.length, 7); // zero airdrop and exhausted operations are omitted
  assert.throws(() => customEconomyGenesis(fixture(), { ...input, initialSupply: "1" }), /合计/);
  assert.throws(() => customEconomyGenesis(fixture(), { ...input, budgets: [...input.budgets.slice(1), input.budgets[1]] }), /重复/);
  const bad = JSON.parse(fixture());
  bad.app_state.economy.authority = toBech32("superfast", new Uint8Array(20).fill(99));
  assert.throws(() => customEconomyGenesis(JSON.stringify(bad), input), /新创世/);
});

test("initial account grants deduct specified unlocked budgets and preserve shared-account balances", () => {
  const budgets = ["1000", "20", "30", "1000", "40", "50", "100", "60"];
  const initial = customEconomyGenesis(fixture(), {
    initialSupply: "2300", budgets: GENESIS_FUNDS.map((name, i) => ({ name, amount: budgets[i] })),
  });
  const target = toBech32("superfast", new Uint8Array(20).fill(42));
  const staged = JSON.parse(initial);
  staged.app_state.auth.accounts.push({ "@type": "/cosmos.auth.v1beta1.BaseAccount", address: target, pub_key: null, account_number: "0", sequence: "0" });
  staged.app_state.bank.balances.push({ address: target, coins: [{ denom: "asfast", amount: "1" }] });
  const raw = JSON.stringify(staged);
  const doc = JSON.parse(applyGenesisGrants(raw, [
    { fund: "community", account: target, amount: "1.000000000000000001" },
    { fund: "network", account: target, amount: "2" },
  ]));
  assert.equal(doc.app_state.economy.genesis_grants[0].amount, "1000000000000000001");
  assert.equal(doc.app_state.economy.funds[0].spent, "1000000000000000001");
  assert.equal(doc.app_state.economy.funds[3].spent, "2000000000000000000");
  assert.equal(doc.app_state.bank.balances.find((b) => b.address === target).coins[0].amount, "3000000000000000002");
  assert.equal(doc.app_state.auth.accounts.filter((a) => a.address === target).length, 1);
  assert.throws(() => applyGenesisGrants(raw, [{ fund: "team", account: target, amount: "1" }]), /锁仓/);
  assert.throws(() => applyGenesisGrants(raw, [{ fund: "community", account: target, amount: "1001" }]), /不足/);
  assert.throws(() => applyGenesisGrants(raw, [{ fund: "network", account: target, amount: "1" }, { fund: "network", account: target, amount: "1" }]), /重复/);
  assert.throws(() => applyGenesisGrants(raw, [{ fund: "network", account: staged.app_state.auth.accounts[0].base_account.address, amount: "1" }]), /地址/);
});
