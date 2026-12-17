// Explicit fault injection in a NEW synthetic loopback stage only. Never
// discovers or controls processes outside this Processes instance.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { setPriority, constants, cpus, totalmem, freemem } from "node:os";
import { parse, stringify } from "lossless-json";
import { ed25519 } from "@noble/curves/ed25519.js";
import { Processes } from "../server/processes.mjs";
import {
  base58,
  concat,
  transferMessage,
  TRANSFER_FORMAT,
} from "../shared/native-wallet.mjs";

const execute = promisify(execFile);
const [stageArg, coreArg, toolArg, soakArg = "30"] = process.argv.slice(2);
const soakSeconds = Number(soakArg);
assert(
  Number.isInteger(soakSeconds) && soakSeconds >= 30 && soakSeconds <= 1800,
);
assert(
  stageArg && coreArg && toolArg,
  "fresh stage, frozen core, frozen stagenet required",
);
const stage = resolve(stageArg),
  core = resolve(coreArg),
  tool = resolve(toolArg);
assert.equal(dirname(stage), resolve("../superfast-node/tmp"));
assert(basename(stage).startsWith("superfast-stage-"));
const environment = { ...process.env, GOMAXPROCS: "2", GOMEMLIMIT: "2GiB" };
const port = randomInt(23000, 47000);
await execute(
  tool,
  [
    "-mode",
    "prepare",
    "-root",
    stage,
    "-rpc-port",
    String(port),
    "-p2p-port",
    String(port + 10),
    "-users",
    "64",
  ],
  { windowsHide: true, env: environment },
);
const manifest = JSON.parse(
  await readFile(join(stage, "manifest.json"), "utf8"),
);
assert.equal(manifest.nodes.length, 4);
const nodes = [];
for (const entry of manifest.nodes) {
  assert(resolve(entry.config).startsWith(stage + "\\"));
  const config = parse(await readFile(entry.config, "utf8"));
  assert.equal(config.chain_id, manifest.chain_id);
  assert.equal(config.listen_ip, "127.0.0.1");
  assert.equal(config.rpc_listen_ip, "127.0.0.1");
  assert(resolve(String(config.data_path)).startsWith(stage + "\\"));
  nodes.push({
    id: `node${entry.index}`,
    executable: core,
    configPath: entry.config,
    rpc: entry.rpc,
    chainID: manifest.chain_id,
    logsDirectory: String(config.logging.directory),
    rpcPort: Number(config.rpc_port),
    p2pPort: Number(config.listen_port),
  });
}
// Reuse the production public-manifest and isolated desktop initialization
// path. This is a new local observer, with no phone/USB or old-profile access.
const networkFile = join(stage, "public-network.json");
const observerRoot = join(stage, "observer-profile");
await execute(
  core,
  ["-config", nodes[0].configPath, "-export-network", networkFile],
  { windowsHide: true, env: environment },
);
await execute(
  core,
  [
    "-init-desktop",
    observerRoot,
    "-network-manifest",
    networkFile,
    "-rpc-port",
    String(port + 4),
    "-p2p-port",
    String(port + 14),
  ],
  { windowsHide: true, env: environment },
);
const observerConfigPath = join(observerRoot, "node.json");
const observerConfig = parse(await readFile(observerConfigPath, "utf8"));
assert.equal(observerConfig.chain_id, manifest.chain_id);
assert.equal(observerConfig.listen_ip, "127.0.0.1");
assert.equal(observerConfig.rpc_listen_ip, "127.0.0.1");
assert(resolve(String(observerConfig.data_path)).startsWith(stage + "\\"));
const observer = {
  id: "observer",
  executable: core,
  configPath: observerConfigPath,
  rpc: `http://127.0.0.1:${port + 4}/`,
  chainID: manifest.chain_id,
  // -init-desktop may omit logging.directory and let the core resolve its
  // default. Supply an explicit stage-local override to the process manager;
  // String(undefined) would instead create an "undefined" log directory.
  logsDirectory: join(stage, "logs", "observer"),
  rpcPort: port + 4,
  p2pPort: port + 14,
};
const allNodes = [...nodes, observer];
const processes = new Processes({ managed: true });
const report = {
  complete: false,
  stage,
  chainID: manifest.chain_id,
  startedAt: new Date().toISOString(),
  coreSHA256: createHash("sha256")
    .update(await readFile(core))
    .digest("hex"),
  cases: [],
  samples: [],
  noPublicNetwork: true,
  scope:
    "four independent local validators and one local observer; planned EOF outages and bounded soak, no hardware/network crash or long-duration guarantee",
  soakSeconds,
  host: { cpu: cpus()[0].model, logicalCPUs: cpus().length, memoryBytes: totalmem() },
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let phase = "startup",
  sequence = 1000000n;
const rpc = async (node, method, params = []) => {
  const start = performance.now();
  const response = await fetch(node.rpc, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(4000),
  });
  const value = parse(await response.text());
  assert(
    response.ok && String(value.id) === "1" && !value.error,
    `${node.id} ${method}: ${value.error?.message || response.status}`,
  );
  report.rpcMaxLatencyMs = Math.max(
    report.rpcMaxLatencyMs || 0,
    performance.now() - start,
  );
  return value.result;
};
const snapshot = async (active) => {
  const values = await Promise.all(
    active.map(async (node) => {
      assert(
        processes.status(node).owned,
        `${node.id} exited unexpectedly during ${phase}`,
      );
      const [status, health, metrics] = await Promise.all([
        rpc(node, "getNodeStatus"),
        rpc(node, "getHealth"),
        rpc(node, "getMetrics"),
      ]);
      assert.equal(status.chain_id, manifest.chain_id);
      assert.equal(typeof status.finalized_hash, "string");
      assert(Number.isSafeInteger(Number(status.finalized_height)));
      return {
        node: node.id,
        height: Number(status.finalized_height),
        slot: Number(status.finalized_slot),
        hash: status.finalized_hash,
        quorum: health.liveness_quorum_ready,
        submissionEnabled: health.transaction_submission_enabled,
        reason: health.transaction_submission_reason,
        mode: status.liveness?.mode || health.liveness_mode,
        connections: Number(metrics.p2p_connections),
        pool: Number(metrics.mempool_size),
        rss: String(metrics.runtime_rss_bytes),
        heap: String(metrics.runtime_heap_alloc_bytes),
        goroutines: String(metrics.runtime_goroutines),
        syncRequests: String(metrics.sync_requests),
        syncFailures: String(metrics.sync_failures),
        protocolDropped: String(metrics.p2p_protocol_jobs_dropped),
        writeDropped: String(metrics.p2p_write_queue_dropped),
        pid: processes.status(node).pid,
      };
    }),
  );
  report.samples.push({ phase, at: new Date().toISOString(), freeMemoryBytes: freemem(), nodes: values });
  return values;
};
const until = async (label, operation, timeout = 90000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await operation()) return;
    await sleep(250);
  }
  throw new Error(`availability timeout: ${label}`);
};
const ready = async (active, minimum = 1) =>
  until("healthy reachable quorum", async () =>
    (await snapshot(active)).every(
      (s) =>
        s.quorum &&
        s.submissionEnabled &&
        s.height >= minimum &&
        s.connections >= active.length - 1,
    ),
  );
const start = async (node) => {
  await processes.start(node);
  const pid = processes.status(node).pid;
  assert(pid);
  setPriority(pid, constants.priority.PRIORITY_BELOW_NORMAL);
  report.ownedPIDs ??= [];
  report.ownedPIDs.push({ node: node.id, pid });
};
const freePorts = async (list) => {
  for (const node of list)
    for (const port of [node.rpcPort, node.p2pPort]) {
      const server = createServer();
      await new Promise((done, fail) => {
        server.once("error", fail);
        server.listen(port, "127.0.0.1", done);
      });
      await new Promise((done) => server.close(done));
    }
};
const signTransfer = async (node) => {
  // Only this newly generated stage's first synthetic identity is loaded.
  const identity = JSON.parse(
    await readFile(join(stage, "keys", "user1.json"), "utf8"),
  );
  const secret = new Uint8Array(
    Buffer.from(identity.private_key_base64, "base64"),
  ).slice(0, 32);
  try {
    assert.equal(
      base58(ed25519.getPublicKey(secret)),
      manifest.user_addresses[0],
    );
    const [head, status] = await Promise.all([
      rpc(node, "getLatestBlockhash"),
      rpc(node, "getNodeStatus"),
    ]);
    const message = transferMessage({
      format: TRANSFER_FORMAT,
      requestID: randomUUID(),
      chainID: manifest.chain_id,
      chainIdentity: status.chain_identity_hash,
      from: manifest.user_addresses[0],
      to: manifest.user_addresses[1],
      amountLamports: (++sequence).toString(),
      feeLamports: "5000",
      recentBlockhash: head.blockhash,
      expiresAt: Date.now() + 120000,
    });
    const signature = ed25519.sign(message, secret);
    return {
      id: base58(signature),
      wire: Buffer.from(
        concat(new Uint8Array([1]), signature, message),
      ).toString("base64"),
    };
  } finally {
    secret.fill(0);
  }
};
const submit = async (node) => {
  const tx = await signTransfer(node);
  assert.equal(await rpc(node, "sendTransaction", [tx.wire]), tx.id);
  return tx.id;
};
const finalized = async (active, id, timeout = 90000) => {
  let canonical;
  await until(`finalize ${id}`, async () => {
    const results = await Promise.all(
      active.map((n) => rpc(n, "getTransaction", [id])),
    );
    if (!results.every((s) => s.finalized)) return false;
    assert(
      results.every(
        (s) =>
          ["confirmed", "finalized"].includes(s.status) &&
          !s.error &&
          s.execution_status_available,
      ),
    );
    const hashes = results.map((s) => s.block_hash || s.blockhash);
    assert(
      hashes[0] && hashes.every((h) => h === hashes[0]),
      "divergent canonical transaction block",
    );
    const receipt = stringify(results[0].execution_receipt);
    assert(receipt && results.every((s) => stringify(s.execution_receipt) === receipt), "canonical receipts differ across replicas");
    canonical = hashes[0];
    return true;
  }, timeout);
  return canonical;
};
const record = (name, details = {}) => {
  report.cases.push({
    name,
    passed: true,
    at: new Date().toISOString(),
    ...details,
  });
  console.log(`PASS ${name}`);
};
// A single uninterrupted restart, measured against a continuously growing head.
// An RPC-only observer has no validator quorum requirement.
const catchupLive = async (targetID, timeout = 300000) => {
  const startAt = performance.now();
  const startedAt = new Date().toISOString();
  const initial = await snapshot(nodes);
  const offlineHead = Math.min(...initial.map((s) => s.height));
  const recovery = { startedAt, timeout, initial, samples: [], liveTransactions: [] };
  report.observerRecovery = recovery;
  await start(observer);
  let consecutive = 0;
  await until("observer reaches growing live head", async () => {
    const values = await snapshot(allNodes);
    const follower = values.at(-1);
    const head = Math.max(...values.slice(0, 4).map((s) => s.height));
    const elapsed = performance.now() - startAt;
    const first = recovery.samples[0];
    const sample = { at: new Date().toISOString(), milliseconds: elapsed, head, observer: follower.height, gap: head - follower.height, blocksPerSecond: first ? (follower.height - first.observer) / ((elapsed - first.milliseconds) / 1000) : 0 };
    recovery.samples.push(sample);
    if (recovery.samples.length % 10 === 0) console.log(`CATCHUP ${follower.height}/${head} gap=${sample.gap} speed=${sample.blocksPerSecond.toFixed(2)} blocks/s elapsed=${(elapsed/1000).toFixed(1)}s`);
    if (recovery.samples.length % 20 === 0) {
      const id = await submit(nodes[0]);
      await finalized(nodes, id);
      recovery.liveTransactions.push(id);
    }
    assert.equal(follower.reason, "consensus_disabled");
    assert(!follower.quorum);
    assert(values.slice(0, 4).every((s) => s.quorum && s.submissionEnabled));
    if (sample.gap > 3 || head <= offlineHead + 3) { consecutive = 0; return false; }
    const blocks = await Promise.all(allNodes.map((n) => rpc(n, "getBlock", [follower.slot])));
    for (const key of ["blockhash", "state_root", "receipt_root", "tx_root"])
      assert(blocks[0][key] && blocks.every((b) => b[key] === blocks[0][key]), `five-node ${key} differs`);
    recovery.common = blocks.map(({ blockhash, height, slot, state_root, receipt_root, tx_root }) => ({ blockhash, height, slot, state_root, receipt_root, tx_root }));
    return ++consecutive >= 3;
  }, timeout);
  await finalized(allNodes, targetID);
  for (const id of recovery.liveTransactions) await finalized(allNodes, id);
  recovery.milliseconds = performance.now() - startAt;
  recovery.finishedAt = new Date().toISOString();
  recovery.complete = true;
};
try {
  process.env.GOMAXPROCS = "8";
  process.env.GOMEMLIMIT = "8GiB";
  for (const node of nodes) await start(node);
  await ready(nodes);
  const baselineID = await submit(nodes[0]);
  await finalized(nodes, baselineID);
  record("baseline signed transfer finalized on all four");

  phase = "observer-online";
  await start(observer);
  await finalized(allNodes, baselineID);
  report.observerPeerID = (await rpc(observer, "getNodeStatus")).peer_id;
  const observerID = await submit(nodes[0]);
  await finalized(allNodes, observerID);
  record("connected observer receives canonical signed transactions");
  phase = "observer-disconnected";
  await processes.stop(observer);
  await freePorts([observer]);
  await until("observer connection removed from all validators", async () =>
    (await snapshot(nodes)).every((s) => s.connections === 3),
  );
  const disconnectedStart = new Date().toISOString();
  const disconnectedEnd = Date.now() + 10000;
  let lastObserverOfflineID;
  while (Date.now() < disconnectedEnd) {
    lastObserverOfflineID = await submit(nodes[0]);
    await finalized(nodes, lastObserverOfflineID);
    await sleep(250);
  }
  const relayErrors = [];
  for (const node of nodes)
    for (const file of await readdir(node.logsDirectory)) {
      if (!file.endsWith(".log")) continue;
      for (const line of (
        await readFile(join(node.logsDirectory, file), "utf8")
      ).split("\n")) {
        let entry;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        if (
          Date.parse(entry.time) >= Date.parse(disconnectedStart) &&
          String(entry.error || "").includes(
            `relay route ${report.observerPeerID}`,
          )
        )
          relayErrors.push({
            node: node.id,
            time: entry.time,
            message: entry.msg,
            error: entry.error,
          });
      }
    }
  report.disconnectedObserverRelayErrors = relayErrors;
  assert.equal(
    relayErrors.length,
    0,
    "offline observer caused repeated blind relay attempts",
  );
  await start(observer);
  await finalized(allNodes, lastObserverOfflineID);
  record(
    "offline observer causes no stale relay flood and catches up after restart",
    { windowSeconds: 10 },
  );
  report.observerOffline = { at: new Date().toISOString(), status: await rpc(observer, "getNodeStatus") };
  await processes.stop(observer);

  phase = "one-validator-offline";
  const before = await snapshot(nodes);
  await processes.stop(nodes[3]);
  await freePorts([nodes[3]]);
  const three = nodes.slice(0, 3);
  await ready(three, Math.max(...before.map((s) => s.height)) + 3);
  const threeID = await submit(nodes[0]);
  await finalized(three, threeID);
  record("3/4 validators keep finalizing with RPC available", { id: threeID });

  phase = "restart-and-catch-up";
  const restartAt = performance.now();
  await start(nodes[3]);
  await ready(nodes);
  await finalized(nodes, threeID);
  record(
    "restarted validator catches up without replacing identity or ledger",
    { milliseconds: performance.now() - restartAt },
  );

  phase = "quorum-lost";
  await processes.stop(nodes[3]);
  await processes.stop(nodes[2]);
  const two = nodes.slice(0, 2);
  await until("quorum unavailable but RPC responsive", async () =>
    (await snapshot(two)).every((s) => !s.quorum && !s.submissionEnabled),
  );
  await sleep(2500); // let already certified prefix drain, then check no new finality
  const halted = await snapshot(two);
  const queuedID = await submit(nodes[0]);
  const haltEnd = Date.now() + 6000;
  while (Date.now() < haltEnd) {
    const current = await snapshot(two);
    assert(
      current.every(
        (s, i) =>
          s.height === halted[i].height &&
          s.hash === halted[i].hash &&
          !s.quorum &&
          !s.submissionEnabled,
      ),
      "finality progressed without a quorum",
    );
    const pending = await rpc(nodes[0], "getTransaction", [queuedID]);
    assert(!pending.finalized, "queued transaction finalized below quorum");
    await sleep(500);
  }
  record(
    "2/4 safely halt finality, RPC stays responsive, signed transaction remains pending",
    { queuedID },
  );

  phase = "quorum-recovery";
  await start(nodes[2]);
  await ready(three);
  await finalized(three, queuedID);
  await start(nodes[3]);
  await ready(nodes);
  const queuedBlock = await finalized(nodes, queuedID);
  record(
    "quorum returns and pending transaction finalizes identically on four ledgers",
    { queuedID, blockhash: queuedBlock },
  );

  phase = "short-soak";
  report.healthyWindow = { from: new Date().toISOString() };
  const soakEnd = Date.now() + soakSeconds * 1000;
  let soakCount = 0;
  while (Date.now() < soakEnd) {
    const id = await submit(nodes[soakCount % nodes.length]);
    await finalized(nodes, id);
    assert(
      (await snapshot(nodes)).every((s) => s.quorum && s.connections >= 3),
    );
    soakCount++;
    if (soakCount % 20 === 0)
      console.log(
        `SOAK ${soakCount} signed transactions, quorum and RPC responsive`,
      );
    await sleep(500);
  }
  record(`${soakSeconds}-second post-recovery signed-transaction soak`, {
    count: soakCount,
  });
  report.healthyWindow.to = new Date().toISOString();

  phase = "full-ledger-reopen";
  for (const node of nodes) await processes.stop(node);
  await freePorts(nodes);
  for (const node of nodes) await start(node);
  await ready(nodes);
  assert.equal(await finalized(nodes, queuedID), queuedBlock);
  await finalized(nodes, baselineID);
  const reopenID = await submit(nodes[0]);
  await finalized(nodes, reopenID);
  phase = "observer-live-catchup";
  await catchupLive(reopenID);
  report.finalObserverCatchupMilliseconds = report.observerRecovery.milliseconds;
  record(
    "all four reopen existing ledgers and continue finalizing; old receipts unchanged",
    { id: reopenID },
  );
  report.complete = true;
} catch (error) {
  report.error = error.stack;
  process.exitCode = 1;
  console.error(error.message);
} finally {
  report.statusBeforeStop = allNodes.map((n) => ({
    node: n.id,
    ...processes.status(n),
  }));
  await processes.close(allNodes);
  await freePorts(allNodes);
  report.ownedNodesStoppedAndPortsReleased = true;
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(stage, "availability-report.json"),
    stringify(report, null, 2) + "\n",
  );
  console.log(
    `Availability evidence: ${join(stage, "availability-report.json")}`,
  );
}
