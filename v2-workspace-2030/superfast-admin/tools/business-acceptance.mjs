// Fresh, funded synthetic stage for signed transfers, EVM, reward accounting,
// durable reopen and one explicitly injected crash. Never read a user wallet.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { createServer } from "node:net";
import { createHash, randomInt } from "node:crypto";
import { parse } from "lossless-json";
import { Processes } from "../server/processes.mjs";

const execute = promisify(execFile);
const [rootArg, coreArg, toolArg] = process.argv.slice(2);
const root = resolve(rootArg),
  core = resolve(coreArg),
  tool = resolve(toolArg);
assert.equal(dirname(root), resolve("../superfast-node/tmp"));
assert(basename(root).startsWith("superfast-stage-"));
const block = randomInt(22000, 48000);
await execute(
  tool,
  [
    "-mode",
    "prepare",
    "-root",
    root,
    "-rpc-port",
    String(block),
    "-p2p-port",
    String(block + 10),
  ],
  { windowsHide: true },
);
const manifest = JSON.parse(
  await readFile(join(root, "manifest.json"), "utf8"),
);
assert.equal(manifest.nodes.length, 4);
const nodes = [];
for (const n of manifest.nodes) {
  const config = parse(await readFile(n.config, "utf8"));
  nodes.push({
    id: `node${n.index}`,
    name: `Synthetic ${n.index}`,
    executable: core,
    configPath: n.config,
    rpc: n.rpc,
    chainID: manifest.chain_id,
    logsDirectory: String(config.logging.directory),
    dataDirectory: String(config.data_path),
    p2pPort: Number(config.listen_port),
  });
}
const processes = new Processes({ managed: true });
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const configHashes = await Promise.all(
  nodes.map(async (n) => hash(await readFile(n.configPath))),
);
const report = {
  complete: false,
  chainID: manifest.chain_id,
  coreSHA256: hash(await readFile(core)),
  checks: {},
  scope:
    "New synthetic loopback chain. All normal shutdowns use managed EOF. One owned disposable node is intentionally killed to test crash recovery; no old chain, user keys or public network.",
};
const rpc = async (n, method, params = []) => {
  const response = await fetch(n.rpc, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(4000),
  });
  const value = parse(await response.text());
  if (value.error) throw new Error(value.error.message);
  return value.result;
};
const wait = async (fn, ms = 30000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    try {
      if (await fn()) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Real business stage timed out");
};
const validators = async () =>
  (await rpc(nodes[0], "getValidatorSet")).validators;
const rewards = (values) =>
  new Map(
    values.map((v) => [
      String(v.account_address),
      {
        total: BigInt(String(v.reward_lamports)),
        self: BigInt(String(v.self_reward_lamports)),
        commission: BigInt(String(v.commission_reward_lamports)),
        delegated: (v.delegations || []).reduce(
          (sum, d) => sum + BigInt(String(d.reward_lamports)),
          0n,
        ),
      },
    ]),
  );
try {
  const upgradeFrom = process.argv[6] ? resolve(process.argv[6]) : undefined;
  if (upgradeFrom) for (const node of nodes) node.executable = upgradeFrom;
  for (const node of nodes) await processes.start(node);
  await wait(async () =>
    (await Promise.all(nodes.map((n) => rpc(n, "getHealth")))).every(
      (h) => Number(h.finalized_height) > 1,
    ),
  );
  const before = rewards(await validators());
  const transfers = await execute(
    tool,
    ["-mode", "transfers", "-root", root, "-count", "32"],
    { windowsHide: true, timeout: 120000, maxBuffer: 1 << 20 },
  );
  assert(transfers.stdout.includes("32 signed transfers finalized"));
  report.checks.signedTransfersFinalizedOnFourNodes = 32;
  await execute(tool, ["-mode", "contracts", "-root", root], {
    windowsHide: true,
    timeout: 180000,
    maxBuffer: 1 << 20,
  });
  report.checks.realEVMContractsAndReceipts = true;
  await execute(
    "pwsh",
    [
      "-NoProfile",
      "-File",
      resolve("../superfast-node/tools/stage_economics_audit.ps1"),
      "-Root",
      root,
    ],
    { windowsHide: true, timeout: 60000, maxBuffer: 1 << 20 },
  );
  report.economics = JSON.parse(
    await readFile(join(root, "economics-audit.json"), "utf8"),
  );
  report.checks.eightBudgetAccountsAndTimeBoundIssuanceOnAllFourNodes = true;
  const credited = rewards(await validators());
  let increment = 0n;
  for (const [id, r] of credited) {
    assert.equal(r.self + r.commission + r.delegated, r.total);
    assert(r.total >= before.get(id).total);
    increment += r.total - before.get(id).total;
  }
  assert(increment > 0n);
  report.actualCumulativeRewardIncreaseLamports = String(increment);
  report.checks.selfDelegationAndCommissionCountersConserveRewardPool = true;
  const state = await rpc(nodes[0], "getNodeStatus");
  const slot = Number(state.finalized_slot),
    block = await rpc(nodes[0], "getBlock", [slot]);
  assert(block.blockhash && block.state_root);
  report.commonBlock = block.blockhash;
  report.commonStateRoot = block.state_root;
  for (const node of nodes) await processes.stop(node);
  if (upgradeFrom) {
    for (const node of nodes) node.executable = core;
    report.upgradeFromSHA256 = hash(await readFile(upgradeFrom));
  }
  for (const node of nodes) await processes.start(node);
  await wait(async () =>
    (await Promise.all(nodes.map((n) => rpc(n, "getHealth")))).every(
      (h) => Number(h.finalized_height) >= Number(state.finalized_height),
    ),
  );
  for (const node of nodes) {
    const b = await rpc(node, "getBlock", [slot]);
    assert.equal(b.blockhash, report.commonBlock);
    assert.equal(b.state_root, report.commonStateRoot);
  }
  for (const [id, r] of rewards(await validators()))
    assert(r.total >= credited.get(id).total);
  report.checks.rewardCountersAndFinalizedStateSurviveGracefulReopen = true;
  if (upgradeFrom)
    report.checks.previousCoreLedgerOpensWithSameIdentityAndHistory = true;
  const faults = {
    complete: false,
    chain_id: manifest.chain_id,
    shutdown: "owned managed stdin EOF",
  };
  const heightAt = async (node) =>
    Number((await rpc(node, "getHealth")).finalized_height);
  const beforeOneDown = await heightAt(nodes[0]);
  await processes.stop(nodes[3]);
  await wait(
    async () => (await heightAt(nodes[0])) >= beforeOneDown + 2,
    45000,
  );
  faults.threeOfFourContinueFinalizing = true;
  await processes.stop(nodes[2]);
  // Drain proposals already certified before EOF, then observe a real lack of quorum.
  await new Promise((done) => setTimeout(done, 2500));
  const halted = await Promise.all(nodes.slice(0, 2).map(heightAt));
  await new Promise((done) => setTimeout(done, 6500));
  assert.deepEqual(await Promise.all(nodes.slice(0, 2).map(heightAt)), halted);
  faults.twoOfFourCannotFinalizeDuringObserved6500ms = true;
  faults.haltedHeights = halted;
  await processes.start(nodes[2]);
  await wait(
    async () => (await heightAt(nodes[0])) > Math.max(...halted),
    45000,
  );
  await processes.start(nodes[3]);
  const recoveredStatus = await rpc(nodes[0], "getNodeStatus");
  await wait(
    async () =>
      (await Promise.all(nodes.map(heightAt))).every(
        (h) => h >= Number(recoveredStatus.finalized_height),
      ),
    45000,
  );
  const recoveredBlocks = await Promise.all(
    nodes.map((n) =>
      rpc(n, "getBlock", [Number(recoveredStatus.finalized_slot)]),
    ),
  );
  assert.equal(new Set(recoveredBlocks.map((b) => b.blockhash)).size, 1);
  assert.equal(new Set(recoveredBlocks.map((b) => b.state_root)).size, 1);
  faults.restoredQuorumAndFourIdenticalRoots = true;
  faults.complete = true;
  await writeFile(
    join(root, "faults-report.json"),
    JSON.stringify(faults, null, 2) + "\n",
  );
  report.checks.managedOneDownQuorumLossAndRecovery = true;
  const target = nodes[3],
    owned = processes.status(target);
  assert(owned.owned && owned.pid);
  process.kill(owned.pid, "SIGKILL"); // Deliberate crash of this fresh owned node only.
  await wait(async () => processes.status(target).state === "failed");
  await processes.start(target);
  await wait(
    async () =>
      Number((await rpc(target, "getHealth")).finalized_height) >=
      Number(state.finalized_height),
  );
  const recovered = await rpc(target, "getBlock", [slot]);
  assert.equal(recovered.blockhash, report.commonBlock);
  assert.equal(recovered.state_root, report.commonStateRoot);
  report.checks.injectedOwnedNodeCrashRecoversSameDurableHistory = true;
  if (process.argv[5]) {
    await execute(
      process.argv[5],
      [resolve("../superfast-node/tools/verify_stage_receipts.py"), root],
      { windowsHide: true, timeout: 60000, maxBuffer: 1 << 20 },
    );
    const receipts = JSON.parse(
      await readFile(join(root, "receipts-after-restart.json"), "utf8"),
    );
    assert(receipts.complete && receipts.after_fault_restart);
    report.checks.independentPythonReceiptMerkleAndEventVerification = {
      receipts: receipts.receipts.length,
      events: receipts.events,
    };
  }
  assert.deepEqual(
    await Promise.all(
      nodes.map(async (n) => hash(await readFile(n.configPath))),
    ),
    configHashes,
  );
  report.checks.configAndIdentityBytesUnchanged = true;
  report.complete = true;
} finally {
  await processes.close(nodes);
  for (const node of nodes)
    for (const port of [Number(new URL(node.rpc).port), node.p2pPort]) {
      const probe = createServer();
      await new Promise((done, fail) => {
        probe.once("error", fail);
        probe.listen(port, "127.0.0.1", done);
      });
      await new Promise((done) => probe.close(done));
    }
  report.checks.allTestProcessesStoppedAndEightPortsReleased = true;
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(root, "business-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
}
console.log(
  JSON.stringify(
    {
      complete: report.complete,
      chainID: report.chainID,
      checks: report.checks,
      actualCumulativeRewardIncreaseLamports:
        report.actualCumulativeRewardIncreaseLamports,
    },
    null,
    2,
  ),
);
