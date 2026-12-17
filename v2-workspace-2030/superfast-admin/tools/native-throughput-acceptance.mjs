// New disposable loopback chain only. Runs prebuilt tools after all compilation
// and functional checks; preserves the separate long-running stability chain.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { createHash, randomInt } from "node:crypto";
import { createServer } from "node:net";
import { setPriority, constants, cpus, totalmem, freemem } from "node:os";
import { parse, stringify } from "lossless-json";
import { Processes } from "../server/processes.mjs";

const execute = promisify(execFile);
const [
  stageArg,
  coreArg,
  toolArg,
  countArg = "4096",
  rateArg = "0",
  usersArg = "4096",
  kindArg = "native",
  diagnosticArg = "",
] = process.argv.slice(2);
assert(
  stageArg && coreArg && toolArg,
  "new stage, prebuilt core and prebuilt stagenet required",
);
const stage = resolve(stageArg),
  core = resolve(coreArg),
  tool = resolve(toolArg);
assert.equal(dirname(stage), resolve("../superfast-node/tmp"));
assert(basename(stage).startsWith("superfast-stage-"));
const count = Number(countArg),
  rate = Number(rateArg),
  users = Number(usersArg);
assert(Number.isInteger(count) && count > 0 && count <= 200000);
assert(Number.isInteger(rate) && rate >= 0 && rate <= 100000);
assert(Number.isInteger(users) && users >= 4 && users <= 8192);
assert(
  ["native", "erc20-transfer", "erc20-transferfrom", "mixed"].includes(kindArg),
);
assert(["", "diagnostic"].includes(diagnosticArg));
if (kindArg !== "native") assert(users >= 6);
const firstPort = randomInt(23000, 47000);
const poolCount = Math.max(32768, Math.min(100000, count * 2));
const poolBytes = 128 << 20;
const toolEnv = { ...process.env, GOMAXPROCS: "2", GOMEMLIMIT: "2GiB" };
await execute(
  tool,
  [
    "-mode",
    "prepare",
    "-root",
    stage,
    "-rpc-port",
    String(firstPort),
    "-p2p-port",
    String(firstPort + 10),
    "-users",
    String(users),
  ],
  { windowsHide: true, env: toolEnv, maxBuffer: 1 << 20 },
);
const manifest = JSON.parse(
  await readFile(join(stage, "manifest.json"), "utf8"),
);
const nodes = [];
for (const entry of manifest.nodes) {
  assert(resolve(entry.config).startsWith(stage + "\\"));
  const config = parse(await readFile(entry.config, "utf8"));
  assert.equal(config.chain_id, manifest.chain_id);
  assert.equal(config.listen_ip, "127.0.0.1");
  assert.equal(config.rpc_listen_ip, "127.0.0.1");
  assert(resolve(String(config.data_path)).startsWith(stage + "\\"));
  config.mempool_max_transactions = poolCount;
  config.mempool_max_bytes = poolBytes;
  await writeFile(entry.config, stringify(config, null, 2) + "\n");
  nodes.push({
    id: `node${entry.index}`,
    name: `Isolated throughput ${entry.index}`,
    executable: core,
    configPath: entry.config,
    rpc: entry.rpc,
    chainID: manifest.chain_id,
    dataDirectory: String(config.data_path),
    logsDirectory: String(config.logging.directory),
    p2pPort: Number(config.listen_port),
    rpcPort: Number(config.rpc_port),
  });
}
const processes = new Processes({ managed: true });
const report = {
  complete: false,
  startedAt: new Date().toISOString(),
  stage,
  chainID: manifest.chain_id,
  coreSHA256: createHash("sha256")
    .update(await readFile(core))
    .digest("hex"),
  host: {
    cpu: cpus()[0]?.model,
    logicalCPUs: cpus().length,
    memoryBytes: totalmem(),
  },
  limits: {
    perNodeGOMAXPROCS: 8,
    perNodeSoftGoMemory: "8GiB",
    perNodeGOGC: process.env.GOGC || "Go default (100)",
    poolCount,
    poolBytes,
    priority: "BELOW_NORMAL",
    exclusiveHardware: false,
  },
  count,
  offeredRate: rate,
  syntheticUsers: users,
  loadKind: kindArg,
  diagnosticOnly: diagnosticArg === "diagnostic",
  resourceSamples: [],
  noPublicNetwork: true,
};
const rpc = async (node, method) => {
  const response = await fetch(node.rpc, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
    signal: AbortSignal.timeout(4000),
  });
  const value = await response.json();
  if (value.error) throw new Error(value.error.message);
  return value.result;
};
const ready = async () => {
  const end = Date.now() + 60000;
  let stableSince = 0,
    previousHandshakes = "";
  while (Date.now() < end) {
    try {
      if (
        (await Promise.all(nodes.map((n) => rpc(n, "getHealth")))).every(
          (s) =>
            Number(s.finalized_height) > 1 &&
            s.liveness_quorum_ready === true &&
            s.liveness_state === "ready" &&
            s.transaction_submission_enabled === true,
        )
      ) {
        const metrics = await Promise.all(
          nodes.map((n) => rpc(n, "getMetrics")),
        );
        const fingerprint = JSON.stringify(
          metrics.map((s) => s.p2p_secure_handshake_ok),
        );
        if (
          metrics.every((s) => Number(s.p2p_connections) >= 3) &&
          fingerprint === previousHandshakes
        ) {
          if (Date.now() - stableSince >= 2000) return;
        } else stableSince = Date.now();
        previousHandshakes = fingerprint;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(
    "fresh throughput chain did not finalize its readiness blocks",
  );
};
let sampler,
  sampling = false;
const sample = async () => {
  if (sampling) return;
  sampling = true;
  try {
    const values = await Promise.all(
      nodes.map(async (n) => {
        const [metrics, health] = await Promise.all([
          rpc(n, "getMetrics"),
          rpc(n, "getHealth"),
        ]);
        return { node: n.id, ...metrics, health };
      }),
    );
    report.resourceSamples.push({
      at: new Date().toISOString(),
      hostFreeBytes: freemem(),
      nodes: values.map((s) => ({
        node: s.node,
        rssBytes: s.runtime_rss_bytes,
        heapBytes: s.runtime_heap_alloc_bytes,
        gomaxprocs: s.gomaxprocs,
        goMemoryLimit: s.go_memory_limit_bytes,
        goroutines: s.runtime_goroutines,
        mempool: s.mempool_size,
        p2pRateLimited: s.p2p_messages_rate_limited,
        dataRateLimited: s.p2p_data_messages_rate_limited,
        consensusRateLimited: s.p2p_consensus_messages_rate_limited,
        protocolQueueDrops: s.p2p_protocol_jobs_dropped,
        writeQueueDrops: s.p2p_write_queue_dropped,
        peerBlocks: s.p2p_peer_blocks,
        signatureCacheHits: s.signature_cache_hits,
        signatureCacheMisses: s.signature_cache_misses,
        finalizedHeight: s.finalized_height,
        finalizedSlot: s.head_slot,
        p2pConnections: s.p2p_connections,
        secureHandshakes: s.p2p_secure_handshake_ok,
        quorumReady: s.health.liveness_quorum_ready,
        livenessState: s.health.liveness_state,
        counters: s.counters,
      })),
    });
  } catch (error) {
    report.resourceSamples.push({
      at: new Date().toISOString(),
      error: error.message,
    });
  } finally {
    sampling = false;
  }
};
try {
  process.env.GOMAXPROCS = "8";
  process.env.GOMEMLIMIT = "8GiB";
  for (const node of nodes) {
    await processes.start(node);
    const state = processes.status(node);
    assert(state.pid);
    setPriority(state.pid, constants.priority.PRIORITY_BELOW_NORMAL);
  }
  report.ownedPIDs = nodes.map((n) => processes.status(n).pid);
  await ready();
  await sample();
  sampler = setInterval(() => void sample(), 500);
  const run = await execute(
    tool,
    [
      "-mode",
      kindArg === "native" ? "throughput" : "contract-throughput",
      "-load-kind",
      kindArg,
      `-verify-load=${diagnosticArg === "diagnostic" ? "false" : "true"}`,
      "-root",
      stage,
      "-count",
      String(count),
      "-rate",
      String(rate),
      "-workers",
      "16",
    ],
    { windowsHide: true, env: toolEnv, timeout: 300000, maxBuffer: 1 << 20 },
  );
  console.log(run.stdout.trim());
  report.throughput = JSON.parse(
    await readFile(
      join(
        stage,
        kindArg === "native"
          ? "throughput-report.json"
          : `${kindArg}-throughput-report.json`,
      ),
      "utf8",
    ),
  );
  assert.equal(report.throughput.complete, true);
  if (kindArg !== "native") {
    report.contractValidation = JSON.parse(
      await readFile(join(stage, `${kindArg}-validation.json`), "utf8"),
    );
    assert.equal(
      report.contractValidation.on_chain_views_and_negative_cases_verified,
      true,
    );
  }
  report.complete = true;
} catch (error) {
  report.error = error.message;
  console.error(error.message);
  process.exitCode = 1;
  try {
    report.throughput = JSON.parse(
      await readFile(
        join(
          stage,
          kindArg === "native"
            ? "throughput-report.json"
            : `${kindArg}-throughput-report.json`,
        ),
        "utf8",
      ),
    );
  } catch {}
} finally {
  clearInterval(sampler);
  while (sampling) await new Promise((r) => setTimeout(r, 20));
  if (report.complete) {
    await sample();
    const baseline = report.resourceSamples[0]?.nodes;
    const violations = [];
    if (!baseline || baseline.length !== 4)
      violations.push({ reason: "missing initial connectivity sample" });
    for (const entry of report.resourceSamples) {
      if (entry.error) {
        violations.push({ at: entry.at, reason: entry.error });
        continue;
      }
      for (const s of entry.nodes) {
        const initial = baseline?.find((n) => n.node === s.node);
        if (
          !Number.isInteger(s.p2pConnections) ||
          s.p2pConnections < 3 ||
          !s.quorumReady ||
          !initial ||
          !Number.isInteger(s.secureHandshakes) ||
          s.secureHandshakes !== initial.secureHandshakes
        )
          violations.push({
            at: entry.at,
            node: s.node,
            connections: s.p2pConnections,
            handshakes: s.secureHandshakes,
            quorumReady: s.quorumReady,
          });
      }
    }
    report.connectivity = {
      passed: violations.length === 0,
      samples: report.resourceSamples.length,
      violations,
    };
    if (violations.length) {
      report.complete = false;
      report.error = "Connectivity/quorum changed during load";
      process.exitCode = 1;
    }
  }
  report.ownedNodeStatusBeforeStop = nodes.map((n) => ({
    node: n.id,
    ...processes.status(n),
  }));
  await processes.close(nodes);
  for (const node of nodes)
    for (const port of [node.rpcPort, node.p2pPort]) {
      const server = createServer();
      await new Promise((done, fail) => {
        server.once("error", fail);
        server.listen(port, "127.0.0.1", done);
      });
      await new Promise((done) => server.close(done));
    }
  report.ownedNodesStoppedAndPortsReleased = true;
  if (report.complete && diagnosticArg !== "diagnostic") {
    try {
      await execute(
        tool,
        [
          "-mode",
          kindArg === "native"
            ? "validate-throughput"
            : "validate-contract-throughput",
          "-load-kind",
          kindArg,
          "-root",
          stage,
        ],
        {
          windowsHide: true,
          env: toolEnv,
          timeout: 180000,
          maxBuffer: 1 << 20,
        },
      );
      const validated = JSON.parse(
        await readFile(
          join(
            stage,
            kindArg === "native"
              ? "native-load-validation.json"
              : `${kindArg}-validation.json`,
          ),
          "utf8",
        ),
      );
      assert.equal(validated.complete, true);
      if (kindArg === "native") report.nativeValidation = validated;
      else report.contractValidation = validated;
    } catch (error) {
      report.complete = false;
      report.error = error.message;
      process.exitCode = 1;
      console.error(error.message);
    }
  }
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(stage, "native-throughput-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    `Public throughput evidence: ${join(stage, "native-throughput-acceptance.json")}`,
  );
}
