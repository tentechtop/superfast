import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { toBech32, fromBech32 } from "@cosmjs/encoding";
import { CosmosWallets } from "./cosmos/wallets.mjs";
import {
  WalletTransactions,
  sfastUnits,
  walletAddress,
} from "./cosmos/transactions.mjs";
import { TxRaw, TxBody } from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx.js";
import { MsgSetWithdrawAddress } from "cosmjs-types/cosmos/distribution/v1beta1/tx.js";

const password = "isolatedwallettransactionpassword";
async function fixture(t) {
  const dir = await mkdtemp(
      resolve("../superfast-node/tmp/superfast-stage-cosmos-money-test-"),
    ),
    wallets = new CosmosWallets(dir);
  t.after(() => wallets.lock());
  for (let i = 0; i < 2; i++) {
    const d = await wallets.begin({
      name: "临时钱包 " + i,
      count: 12,
      password,
    });
    await wallets.confirm({
      token: d.token,
      answers: d.indices.map((n) => d.words[n]),
    });
    d.words = [];
  }
  const [a, b] = wallets.status().wallets;
  await wallets.select(a.id);
  const runtime = {
    height: 10n,
    sequence: 0n,
    broadcasts: 0,
    offline: false,
    chainId: "superfast-local-12345",
  };
  const chain = {
    manager: {
      deploymentSource: async () => ({ genesisSHA256: "b".repeat(64) }),
    },
    node: async () => ({
      id: "node",
      ports: { comet: 26657 },
      height: runtime.height,
      chainId: runtime.chainId,
    }),
    account: async () => ({ accountNumber: 4n, sequence: runtime.sequence }),
    call: async (_port, method, params) => {
      if (method === "broadcast_tx_sync") {
        runtime.broadcasts++;
        runtime.raw = Buffer.from(params.tx, "base64");
        if (runtime.offline) throw Error("connection lost");
        return { code: 0 };
      }
      return { hash: service.records[0].hash, tx_result: { code: 0 } };
    },
  };
  const service = new WalletTransactions({
    governance: chain,
    wallets,
    dataDirectory: dir,
  });
  const validator = toBech32("superfastvaloper", fromBech32(b.address).data),
    state = {
      address: a.address,
      spendable: "10000000000000000000",
      validators: [
        {
          address: validator,
          status: 3,
          jailed: false,
          minSelf: "1000000000000000000",
        },
      ],
      delegations: [
        { validator, amount: "1000000000000000000", rewards: "10" },
      ],
      withdrawAddress: a.address,
      ownValidator: "",
      commission: "0",
    };
  service.overview = async () => state;
  const prepare = (more = {}) =>
    service.prepare({
      nodeId: "node",
      walletId: a.id,
      action: "send",
      recipient: b.ethereum,
      amount: "0.000000000000000001",
      ...more,
    });
  return { service, wallets, a, b, runtime, state, prepare, validator };
}
test("native wallet uses exact 18-decimal amounts and validates network address prefixes and checksum", () => {
  assert.equal(
    sfastUnits("9007199254740993.000000000000000001"),
    "9007199254740993000000000000000001",
  );
  for (const n of ["1e5", "-1", "1.0000000000000000001", "00.1", "Infinity"])
    assert.throws(() => sfastUnits(n));
  assert.throws(() =>
    walletAddress(toBech32("cosmos", new Uint8Array(20).fill(1))),
  );
  assert.throws(() =>
    walletAddress("0x0000000000000000000000000000000000000000"),
  );
});
test("fixed wallet transfer signs the reviewed amount once and persists uncertain broadcast without resending", async (t) => {
  const f = await fixture(t),
    p = await f.prepare();
  await assert.rejects(
    f.service.submit({ id: p.id, password: "wrong" }),
    /密码/,
  );
  assert.equal(f.runtime.broadcasts, 0);
  f.runtime.offline = true;
  await assert.rejects(f.service.submit({ id: p.id, password }), /connection/);
  assert.equal(f.runtime.broadcasts, 1);
  const raw = TxRaw.decode(f.runtime.raw),
    body = TxBody.decode(raw.bodyBytes);
  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0].typeUrl, MsgSend.typeUrl);
  assert.equal(MsgSend.decode(body.messages[0].value).amount[0].amount, "1");
  await f.service.load();
  await f.service.submit({ id: p.id, password });
  assert.equal(f.runtime.broadcasts, 1);
  assert.equal(f.service.records[0].status, "confirmed");
  const file = await readFile(f.service.file, "utf8");
  assert.ok(!file.includes(password));
  assert.ok(!file.includes("mnemonic"));
});
test("changed wallet, sequence, network, expired quote or tampered body cannot submit", async (t) => {
  const f = await fixture(t),
    p = await f.prepare();
  await f.wallets.select(f.b.id);
  await assert.rejects(f.service.submit({ id: p.id, password }), /钱包已切换/);
  await f.wallets.select(f.a.id);
  f.runtime.sequence = 1n;
  await assert.rejects(f.service.submit({ id: p.id, password }), /序号/);
  f.runtime.sequence = 0n;
  f.runtime.chainId = "superfast-local-456";
  await assert.rejects(f.service.submit({ id: p.id, password }), /网络/);
  f.runtime.chainId = "superfast-local-12345";
  f.runtime.height = BigInt(p.timeoutHeight);
  await assert.rejects(f.service.submit({ id: p.id, password }), /高度/);
  f.runtime.height = 10n;
  f.service.records[0].intent.amount = "2";
  await assert.rejects(f.service.submit({ id: p.id, password }), /摘要/);
  assert.equal(f.runtime.broadcasts, 0);
});
test("staking protects available funds, delegated principal, withdrawal destination and unlisted capabilities", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    f.prepare({ action: "delegate", validator: f.validator, amount: "10" }),
    /余额不足/,
  );
  await assert.rejects(
    f.prepare({
      action: "undelegate",
      validator: f.validator,
      amount: "1.000000000000000001",
    }),
    /超过/,
  );
  await assert.rejects(f.prepare({ messages: [] }), /字段/);
  const p = await f.prepare({ action: "rewards", validator: f.validator });
  f.state.withdrawAddress = f.b.address;
  await assert.rejects(f.service.submit({ id: p.id, password }), /到账地址/);
  assert.equal(f.runtime.broadcasts, 0);
});
test("only the current wallet can set its reward address, and the reviewed address is signed", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    f.prepare({ action: "withdraw-address", recipient: "invalid" }),
    /地址/,
  );
  await assert.rejects(
    f.prepare({ action: "withdraw-address", recipient: f.a.address }),
    /相同/,
  );
  const p = await f.prepare({ action: "withdraw-address", recipient: f.b.ethereum });
  assert.equal(p.intent.previousRecipient, f.a.address);
  assert.equal(p.intent.recipient, f.b.address);
  f.state.withdrawAddress = f.b.address;
  await assert.rejects(f.service.submit({ id: p.id, password }), /相同|到账地址/);
  assert.equal(f.runtime.broadcasts, 0);
  f.state.withdrawAddress = f.a.address;
  await f.service.submit({ id: p.id, password });
  const body = TxBody.decode(TxRaw.decode(f.runtime.raw).bodyBytes);
  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0].typeUrl, MsgSetWithdrawAddress.typeUrl);
  const msg = MsgSetWithdrawAddress.decode(body.messages[0].value);
  assert.equal(msg.delegatorAddress, f.a.address);
  assert.equal(msg.withdrawAddress, f.b.address);
  await f.service.load();
  assert.equal(f.service.records[0].intent.recipient, f.b.address);
});
