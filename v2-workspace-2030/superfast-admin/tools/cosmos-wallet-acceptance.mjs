import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { NodeManager } from "../desktop/cosmos/manager.mjs";
import { CosmosWallets } from "../desktop/cosmos/wallets.mjs";
import { Governance, cometCall } from "../desktop/cosmos/governance.mjs";
import { WalletTransactions } from "../desktop/cosmos/transactions.mjs";
import { fromBech32, toBech32 } from "@cosmjs/encoding";

const stage = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-finance-"),
  ),
  dataDirectory = join(stage, "panel");
await mkdir(dataDirectory);
const executable = resolve("../super-fast-cosmos/bin/superfastd.exe"),
  manager = new NodeManager({ executable, dataDirectory }),
  wallets = new CosmosWallets(dataDirectory),
  password = randomBytes(24).toString("hex");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, label) {
  const end = Date.now() + 90000;
  while (Date.now() < end) {
    const r = await fn();
    if (r) return r;
    await wait(500);
  }
  throw Error("Timeout: " + label);
}
async function cli(home, args) {
  return new Promise((yes, no) => {
    const child = spawn(executable, [...args, "--home", home], {
      windowsHide: true,
      stdio: "pipe",
    });
    let output = "",
      error = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (error += d));
    child.stdin.on("error", () => {});
    child.stdin.end(password + "\n" + password + "\n");
    child.on("error", no);
    child.on("exit", (code) => {
      if (code)
        no(
          Error(
            "Temporary fixture command failed: " +
              error.replaceAll(password, "[redacted]"),
          ),
        );
      else yes(JSON.parse(output));
    });
  });
}
const report = {
  stage,
  platform: process.platform,
  coreSHA256: createHash("sha256")
    .update(await readFile(executable))
    .digest("hex"),
  result: "RUNNING",
  transactions: {},
};
console.log("Finance stage:", stage);
try {
  const networkId = await manager.createNetwork(stage, {
    name: "钱包金融隔离验收",
    count: 4,
    stake: "100000",
    password,
  });
  await manager.createNodes(stage, {
    name: "新验证者候选",
    count: 1,
    networkId,
  });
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
  await manager.startAll();
  await until(
    async () =>
      (await manager.snapshot()).nodes.every((n) => BigInt(n.height || 0) > 2n),
    "all nodes",
  );
  const n = manager.profile.nodes[0],
    full = manager.profile.nodes[4],
    g = new Governance({ manager, wallets, dataDirectory }),
    service = new WalletTransactions({ governance: g, wallets, dataDirectory }),
    local = wallets.status().wallets;
  const key = await cli(n.home, [
    "keys",
    "show",
    "validator",
    "--keyring-backend",
    "file",
    "--output",
    "json",
  ]);
  const valoper = toBech32("superfastvaloper", fromBech32(key.address).data);
  await until(
    async () => BigInt((await g.node(n.id)).height) > 8n,
    "temporary validator rewards",
  );
  const withdrawal = await cli(n.home, [
    "tx",
    "distribution",
    "withdraw-rewards",
    valoper,
    "--commission",
    "--from",
    "validator",
    "--keyring-backend",
    "file",
    "--chain-id",
    n.chainId,
    "--node",
    `tcp://127.0.0.1:${n.ports.comet}`,
    "--fees",
    "300000000000000asfast",
    "--gas",
    "300000",
    "--yes",
    "--output",
    "json",
  ]);
  await until(async () => {
    try {
      const r = await cometCall(n.ports.comet, "tx", {
        hash: Buffer.from(withdrawal.txhash, "hex").toString("base64"),
        prove: false,
      });
      assert.equal(Number(r.tx_result.code || 0), 0, r.tx_result.log);
      return true;
    } catch (e) {
      if (e.code === "ERR_ASSERTION") throw e;
      return false;
    }
  }, "temporary rewards withdrawal");
  for (const w of local) {
    const r = await cli(n.home, [
      "tx",
      "bank",
      "send",
      "validator",
      w.address,
      "2000000000000000000asfast",
      "--keyring-backend",
      "file",
      "--chain-id",
      n.chainId,
      "--node",
      `tcp://127.0.0.1:${n.ports.comet}`,
      "--fees",
      "300000000000000asfast",
      "--gas",
      "300000",
      "--yes",
      "--output",
      "json",
    ]);
    assert.equal(Number(r.code || 0), 0, r.raw_log);
    await until(async () => {
      try {
        const x = await cometCall(n.ports.comet, "tx", {
          hash: Buffer.from(r.txhash, "hex").toString("base64"),
          prove: false,
        });
        assert.equal(Number(x.tx_result.code || 0), 0);
        return true;
      } catch (e) {
        if (e.code === "ERR_ASSERTION") throw e;
        return false;
      }
    }, "funding");
  }
  await wallets.select(local[0].id);
  const base = { nodeId: n.id, walletId: local[0].id };
  async function execute(v) {
    const p = await service.prepare({ ...base, ...v });
    const sent = await service.submit({ id: p.id, password });
    assert.equal(sent.status, "submitted", sent.error);
    await until(async () => {
      const r = await service.receipt(p.id);
      if (r.status === "submitted") return false;
      assert.equal(r.status, "confirmed", r.error);
      return true;
    }, v.action);
    report.transactions[v.action] = sent.hash;
    return p;
  }
  let state = await service.overview(base);
  assert.equal(state.spendable, "2000000000000000000");
  assert.equal(state.delegated, "0");
  report.validatorsBefore = state.validators.length;
  const send = await execute({
    action: "send",
    recipient: local[1].ethereum,
    amount: "0.000000000000000001",
  });
  const receiving = await service.overview({ ...base, walletId: local[1].id });
  assert.equal(receiving.balance, "2000000000000000001");
  const incoming = await service.history({ ...base, walletId: local[1].id });
  assert.ok(
    incoming.items.some(
      (t) =>
        t.incoming &&
        t.hash === report.transactions.send &&
        t.transfers.some((x) => x.amount === "1"),
    ),
  );
  report.incomingHistoryVerified = true;
  await service.submit({ id: send.id, password }); // Confirmed submission must query only.
  await execute({
    action: "validator",
    validatorNodeId: full.id,
    amount: "1",
    minSelf: "1",
    moniker: "临时新验证者",
    commission: "10",
    maxCommission: "20",
    maxChange: "1",
  });
  await until(async () => {
    state = await service.overview(base);
    return (
      state.validators.find((v) => v.address === state.ownValidator)?.status ===
      3
    );
  }, "new validator bonded");
  report.validatorsAfter = state.validators.length;
  assert.equal(report.validatorsAfter, report.validatorsBefore + 1);
  assert.equal(manager.node(full.id).role, "validator");
  report.nodeRoleUpdated = true;
  await execute({ action: "self", amount: "0.02" });
  const target = state.validators.find(
    (v) => v.address !== state.ownValidator,
  ).address;
  await execute({ action: "delegate", validator: target, amount: "0.01" });
  await until(async () => {
    state = await service.overview(base);
    return (
      BigInt(
        state.delegations.find((d) => d.validator === target)?.rewards || 0,
      ) > 0n
    );
  }, "delegation reward");
  report.delegationRewards = state.delegations.find(
    (d) => d.validator === target,
  ).rewards;
  const recipientBefore = BigInt(
    (await service.overview({ ...base, walletId: local[1].id })).balance,
  );
  await execute({ action: "withdraw-address", recipient: local[1].address });
  state = await service.overview(base);
  assert.equal(state.withdrawAddress, local[1].address);
  await execute({ action: "rewards", validator: target });
  await until(async () => {
    state = await service.overview(base);
    return BigInt(state.commission) > 0n;
  }, "validator commission");
  await execute({ action: "commission" });
  assert.ok(
    BigInt((await service.overview({ ...base, walletId: local[1].id })).balance) > recipientBefore,
    "delegation rewards or commission should arrive at the selected address",
  );
  report.withdrawAddressVerified = true;
  await execute({ action: "undelegate", validator: target, amount: "0.005" });
  state = await service.overview(base);
  assert.equal(state.unbondingTotal, "5000000000000000");
  assert.equal(state.unbondingSeconds, "604800");
  assert.ok(state.unbonding[0].completionTime);
  report.unbonding = state.unbonding;
  await assert.rejects(
    service.prepare({
      ...base,
      action: "undelegate",
      validator: target,
      amount: "1",
    }),
    /超过/,
  );
  wallets.lock();
  await wallets.unlock(password);
  await service.load();
  assert.equal(service.records.length, 8);
  report.passwordReopen = true;
  report.result = "PASS";
} catch (e) {
  report.result = "FAIL";
  report.error = e.message;
  throw e;
} finally {
  wallets.lock();
  await manager.stopAll();
  for (const port of manager.profile.nodes.flatMap((n) =>
    Object.values(n.ports),
  )) {
    const s = createServer();
    await new Promise((r, j) =>
      s.once("error", j).listen(port, "127.0.0.1", r),
    );
    await new Promise((r) => s.close(r));
  }
  report.allStopped = true;
  report.portsReleased = manager.profile.nodes.length * 4;
  await writeFile(
    join(stage, "verification.json"),
    JSON.stringify(report, null, 2),
  );
}
console.log(JSON.stringify(report));
