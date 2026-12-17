import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { CosmosWallets } from "./cosmos/wallets.mjs";
import {
  Governance,
  AUTHORITY,
  verifySignature,
} from "./cosmos/governance.mjs";
import {
  QueryAccountRequest,
  QueryAccountResponse,
} from "cosmjs-types/cosmos/auth/v1beta1/query.js";
import { QueryBalanceResponse } from "cosmjs-types/cosmos/bank/v1beta1/query.js";
import { BaseAccount } from "cosmjs-types/cosmos/auth/v1beta1/auth.js";
import { TxBody, AuthInfo, TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { BinaryWriter } from "cosmjs-types/binary.js";
import { BinaryReader } from "cosmjs-types/binary.js";
const b64 = (v) => Buffer.from(v).toString("base64"),
  password = "isolatedtestpassword";
test("validator retirement never trusts another genesis or an unverified external RPC", async () => {
  const target = { id: "target", chainId: "superfast-local-123" };
  const other = { id: "other", chainId: target.chainId, peerId: "peer-other" };
  const unverified = { id: "unverified", chainId: target.chainId };
  const same = { id: "same", chainId: target.chainId, peerId: "peer-same" };
  const manager = {
    profile: { nodes: [other, unverified, same] },
    networkIdentity: async (node) => ({ chainId: target.chainId, genesisSHA256: node.id === "other" ? "b".repeat(64) : "a".repeat(64) }),
    controller: () => ({ owned: false }),
  };
  const governance = new Governance({ manager, wallets: {}, dataDirectory: "." });
  const queried = [];
  governance.node = async (id) => { queried.push(id); return { id }; };
  assert.deepEqual(await governance.retirementSource(target), { id: "same" });
  assert.deepEqual(queried, ["same"]);
  manager.profile.nodes = [other, unverified];
  await assert.rejects(governance.retirementSource(target), /可核验身份的在线节点/);
  assert.deepEqual(queried, ["same"]);
});
test("governance records and notes remain isolated when chain IDs match but genesis differs", async (t) => {
  const f = await fixture(t);
  const chainId = "superfast-test", a = "a".repeat(64), b = "b".repeat(64);
  f.g.manager.nodeGroups = async () => [
    { chainId, genesisSHA256: a, verified: true },
    { chainId, genesisSHA256: b, verified: true },
  ];
  const intent = { kind: "opinion", title: "测试", reason: "隔离" };
  f.g.drafts = [
    { id: "legacy", chainId, intent },
    { id: "a", chainId, genesisSHA256: a, intent },
    { id: "b", chainId, genesisSHA256: b, intent },
  ];
  f.g.memberNotes = [
    { chainId, address: f.addresses[0], name: "legacy" },
    { chainId, genesisSHA256: b, address: f.addresses[0], name: "other" },
  ];
  f.g.records = [
    { id: "a", chainId, genesisSHA256: a },
    { id: "b", chainId, genesisSHA256: b },
  ];
  f.g.view = (record) => record;
  f.g.state = async () => ({ chainId, queryHeight: "1", chainMillis: "2", governors: [] });
  const overview = await f.g.overview("node");
  assert.deepEqual(overview.drafts.map((d) => d.id), ["a"]);
  assert.deepEqual(overview.records.map((r) => r.id), ["a"]);
  assert.deepEqual(overview.memberNotes, []);
  assert.equal(overview.unassignedLegacy, 2);
  await f.g.saveMemberNote({ nodeId: "node", address: f.addresses[0], name: "current" });
  assert.deepEqual(f.g.memberNotes.map((n) => n.name).sort(), ["current", "legacy", "other"]);
});
async function fixture(t, initialized = true) {
  const dir = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-governance-"),
  );
  const wallets = new CosmosWallets(dir);
  t.after(() => wallets.lock());
  for (let i = 0; i < 2; i++) {
    const d = await wallets.begin({ name: "验收 " + i, count: 12, password });
    await wallets.confirm({
      token: d.token,
      answers: d.indices.map((n) => d.words[n]),
    });
    d.words = [];
  }
  const addresses = wallets.status().wallets.map((w) => w.address);
  const state = {
    enabled: true,
    authority: AUTHORITY,
    governors: initialized ? addresses : [],
    threshold: initialized ? 2 : 0,
    funds: [
      {
        name: "founder",
        allocation: "200000000000000000000000000",
        spent: "0",
        nonce: 0,
      },
    ],
    genesis_millis: 1,
  };
  const runtime = {
    sequence: 0n,
    height: 10n,
    broadcasts: 0,
    timeout: false,
    receipt: false,
    txCode: 0,
  };
  let hash;
  const manager = {
    node: () => ({
      id: "node",
      chainId: "superfast-test",
      peerId: "peer",
      ports: { comet: 26657 },
    }),
    deploymentSource: async () => ({ genesisSHA256: "a".repeat(64) }),
  };
  const call = async (_port, method, p) => {
    if (method === "broadcast_tx_sync") {
      runtime.broadcasts++;
      hash = createHash("sha256")
        .update(Buffer.from(p.tx, "base64"))
        .digest("hex")
        .toUpperCase();
      if (runtime.timeout) throw new Error("timeout");
      return { code: runtime.txCode, hash };
    }
    if (method === "tx") {
      if (!runtime.receipt) throw new Error("not found");
      return { hash, tx_result: { code: runtime.txCode } };
    }
    let value;
    if (p.path === "/superfast.economy.v1.Query/State")
      value = BinaryWriter.create()
        .uint32(10)
        .string(JSON.stringify(state))
        .finish();
    else if (p.path === "/cosmos.auth.v1beta1.Query/Account") {
      const { address } = QueryAccountRequest.decode(
        Buffer.from(p.data, "hex"),
      );
      value = QueryAccountResponse.encode({
        account: {
          typeUrl: "/cosmos.auth.v1beta1.BaseAccount",
          value: BaseAccount.encode({
            address,
            accountNumber: 9007199254740993n,
            sequence: runtime.sequence,
          }).finish(),
        },
      }).finish();
    } else if (p.path === "/cosmos.bank.v1beta1.Query/Balance")
      value = QueryBalanceResponse.encode({
        balance: { denom: "asfast", amount: "1000000000000000000" },
      }).finish();
    else throw new Error("unexpected query");
    return { response: { value: b64(value) } };
  };
  const g = new Governance({
    manager,
    wallets,
    dataDirectory: dir,
    call,
    status: async () => ({
      node_info: { network: "superfast-test", id: "peer" },
      sync_info: { latest_block_height: String(runtime.height) },
    }),
  });
  const prepare = () =>
    g.prepare({
      nodeId: "node",
      action: "assign-beneficiary",
      recipient: addresses[0],
      signers: addresses,
    });
  return { g, wallets, addresses, state, runtime, prepare };
}
test("founder binding uses two real independent signatures, exact integers and confirmed receipts", async (t) => {
  const f = await fixture(t),
    p = await f.prepare();
  assert.equal(p.status, "prepared");
  await assert.rejects(f.g.submit(p.id), /签名/);
  await f.g.sign(p.id, password);
  const packet = f.g.export(p.id);
  assert.equal(packet.signers[0].accountNumber, "9007199254740993");
  for (const s of packet.signers)
    assert.equal(verifySignature(s, f.g.doc(packet, s), s.signature), true);
  assert.equal((await f.g.submit(p.id)).status, "submitted");
  assert.equal((await f.g.receipt(p.id)).status, "submitted");
  f.runtime.receipt = true;
  assert.equal((await f.g.receipt(p.id)).status, "confirmed");
  assert.equal(f.runtime.broadcasts, 1);
});
test("initial governance always requires the original authority, never a new local wallet", async (t) => {
  const f = await fixture(t, false),
    p = await f.g.prepare({
      nodeId: "node",
      action: "configure-governance",
      governors: f.addresses,
      threshold: 2,
    });
  assert.deepEqual(p.signers, [{ address: AUTHORITY, signed: false }]);
  await assert.rejects(f.g.sign(p.id, password), /没有/);
  const packet = f.g.export(p.id);
  packet.signers[0].signature = b64(Buffer.alloc(64));
  await assert.rejects(f.g.import(p.id, packet), /签名校验/);
  await assert.rejects(f.g.submit(p.id), /签名/);
  assert.equal(f.runtime.broadcasts, 0);
});
test("external signatures bind chain, body, signer ordering, key, account and sequence", async (t) => {
  const f = await fixture(t),
    p = await f.prepare(),
    packet = f.g.export(p.id);
  for (const s of packet.signers)
    s.signature = b64(f.wallets.signGovernance(s.address, f.g.doc(packet, s)));
  for (const mutate of [
    (v) => (v.chainId = "other"),
    (v) => v.signers.reverse(),
    (v) => (v.signers[0].sequence = "9"),
    (v) => (v.signers[0].signature = b64(Buffer.alloc(64))),
  ]) {
    const copy = structuredClone(packet);
    mutate(copy);
    await assert.rejects(f.g.import(p.id, copy));
  }
  await f.g.import(p.id, packet);
  assert.equal(
    f.g.view(f.g.record(p.id)).signers.every((s) => s.signed),
    true,
  );
  f.runtime.sequence++;
  await assert.rejects(f.g.submit(p.id), /序号/);
  assert.equal(f.runtime.broadcasts, 0);
});
test("persisted transaction tampering cannot turn governance into arbitrary wallet signing", async (t) => {
  const f = await fixture(t),
    p = await f.prepare(),
    record = f.g.records[0],
    original = record.body;
  const body = TxBody.decode(Buffer.from(record.body, "base64"));
  body.messages[0].typeUrl = "/cosmos.bank.v1beta1.MsgSend";
  record.body = b64(TxBody.encode(body).finish());
  await assert.rejects(f.g.sign(p.id, password), /不一致/);
  assert.throws(() => f.g.export(p.id), /不一致/);
  record.body = original;
  const auth = AuthInfo.decode(Buffer.from(record.auth, "base64"));
  auth.fee.amount[0].amount = "999999999999999999999";
  record.auth = b64(AuthInfo.encode(auth).finish());
  await f.g.save();
  await assert.rejects(f.g.load(), /无法读取/);
  await assert.rejects(f.g.sign(p.id, password), /不一致/);
});
test("state changes reject stale consent and broadcast uncertainty never resends a transaction", async (t) => {
  const f = await fixture(t),
    p = await f.prepare();
  await f.g.sign(p.id, password);
  f.state.funds[0].beneficiary = f.addresses[1];
  await assert.rejects(f.g.submit(p.id), /状态已变化/);
  delete f.state.funds[0].beneficiary;
  f.runtime.timeout = true;
  await assert.rejects(f.g.submit(p.id), /timeout/);
  assert.equal(f.g.record(p.id).status, "submitted");
  assert.equal((await f.g.submit(p.id)).status, "submitted");
  assert.equal(f.runtime.broadcasts, 1);
  f.runtime.receipt = true;
  f.runtime.txCode = 5;
  assert.equal((await f.g.receipt(p.id)).status, "failed");
});

test("height governance encodes immutable proposal payload and real signatures; execution waits for height and version", async (t) => {
  const f = await fixture(t);
  f.state.governance = {
    version: 1,
    periods: { voting_blocks: 120000, waiting_blocks: 18000 },
    proposal_count: 1,
    event_count: 0,
  };
  const intent = {
    kind: "release-budget",
    title: "精确拨付",
    reason: "临时测试",
    fund: "community",
    recipient: f.addresses[1],
    amount: "1000000000000000001",
  };
  const p = await f.g.prepare({
    nodeId: "node",
    action: "propose",
    signer: f.addresses[0],
    intent,
  });
  await f.g.sign(p.id, password);
  const raw = TxBody.decode(Buffer.from(f.g.export(p.id).body, "base64")),
    r = new BinaryReader(raw.messages[0].value);
  let payload;
  while (r.pos < r.len) {
    const tag = r.uint32();
    if (tag === 74) payload = JSON.parse(r.string());
    else r.skipType(tag & 7);
  }
  assert.deepEqual(payload, intent);
  f.state.proposals = [
    {
      id: 1,
      version: 1,
      intent,
      status: "passed",
      execute_height: 15,
      deadline: 12,
      votes: [],
      governors: f.addresses,
      threshold: 2,
    },
  ];
  const execute = () =>
    f.g.prepare({
      nodeId: "node",
      action: "execute-proposal",
      proposalId: "1",
      signers: f.addresses,
    });
  await assert.rejects(execute(), /高度/);
  f.runtime.height = 15n;
  const execution = await execute();
  await f.g.sign(execution.id, password);
  assert.equal(
    f.g.export(execution.id).signers.filter((s) => s.signature).length,
    2,
  );
  f.state.proposals[0].intent = { ...intent, amount: "2" };
  await assert.rejects(f.g.submit(execution.id), /内容已变化/);
  f.state.proposals[0].intent = intent;
  const packet = f.g.export(execution.id);
  const other = new Governance({
    manager: f.g.manager,
    wallets: f.g.wallets,
    dataDirectory: await mkdtemp(
      resolve("../superfast-node/tmp/superfast-stage-cosmos-governance-peer-"),
    ),
    call: f.g.call,
    status: f.g.status,
  });
  await other.receive("node", packet);
  assert.equal(other.records.length, 1);
  await assert.rejects(other.archive(execution.id), /尚未过期/);
  assert.equal(other.export(execution.id).body, packet.body);
  await other.receive("node", packet);
  assert.equal(other.records.length, 1);
  await assert.rejects(
    other.receive("node", { ...packet, chainId: "superfast-local-9999" }),
    /签名|网络/,
  );
  f.state.governance.version = 2;
  await assert.rejects(f.g.submit(execution.id), /版本/);
  f.runtime.height = BigInt(packet.timeoutHeight) + 1n;
  await other.archive(execution.id);
  assert.equal(other.records.length, 0);
  await assert.rejects(f.prepare(), /./); // Old binding must not bypass activated governance.
});

test("governance drafts persist only public intent and height periods require positive integer counts", async (t) => {
  const f = await fixture(t);
  f.state.governance = {
    version: 1,
    periods: { voting_blocks: 120000, waiting_blocks: 18000 },
  };
  const intent = {
    kind: "periods",
    title: "修改期限",
    reason: "临时测试",
    periods: { voting_blocks: 120000, waiting_blocks: 18000 },
  };
  await f.g.saveDraft({ nodeId: "node", intent });
  await f.g.load();
  assert.deepEqual(f.g.drafts[0].intent, intent);
  await f.g.saveMemberNote({
    nodeId: "node",
    address: f.addresses[0],
    name: "临时成员备注",
  });
  await f.g.load();
  assert.equal(f.g.memberNotes[0].name, "临时成员备注");
  assert.deepEqual(f.state.governors, f.addresses);
  await assert.rejects(
    f.g.prepare({
      nodeId: "node",
      action: "propose",
      signer: f.addresses[0],
      intent: {
        ...intent,
        periods: { voting_blocks: 1.5, waiting_blocks: 18000 },
      },
    }),
    /整数/,
  );
  await assert.rejects(
    f.g.prepare({
      nodeId: "node",
      action: "propose",
      signer: f.addresses[0],
      intent: { ...intent, command: "arbitrary" },
    }),
    /字段/,
  );
});
