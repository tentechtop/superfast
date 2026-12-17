// Actual deployments on a NEW loopback stage; never opens an existing stage.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { createHash, randomInt } from "node:crypto";
import { createServer } from "node:net";
import { Processes } from "../server/processes.mjs";

const execute = promisify(execFile);
const [stageArg, coreArg, toolArg] = process.argv.slice(2);
assert(stageArg && coreArg && toolArg, "New stage, core and stagenet required");
const stage = resolve(stageArg),
  core = resolve(coreArg),
  tool = resolve(toolArg);
assert.equal(dirname(stage), resolve("../superfast-node/tmp"));
assert(basename(stage).startsWith("superfast-stage-"));
const port = randomInt(24000, 47000);
const run = (mode) =>
  execute(tool, ["-mode", mode, "-root", stage], {
    windowsHide: true,
    timeout: 180000,
    maxBuffer: 1 << 20,
  });
// The existing prepare tool refuses a pre-existing directory and uses random
// stage identities, never the fixed genesis private key.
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
  ],
  { windowsHide: true },
);
const manifest = JSON.parse(
  await readFile(join(stage, "manifest.json"), "utf8"),
);
const nodes = await Promise.all(
  manifest.nodes.map(async (entry) => {
    const config = JSON.parse(await readFile(entry.config, "utf8"));
    assert.equal(config.rpc_listen_ip, "127.0.0.1");
    assert.equal(config.listen_ip, "127.0.0.1");
    assert.equal(config.chain_id, manifest.chain_id);
    assert(resolve(config.data_path).startsWith(stage + "\\"));
    return {
      id: `node${entry.index}`,
      name: `Synthetic contract ${entry.index}`,
      executable: core,
      configPath: entry.config,
      rpc: entry.rpc,
      chainID: manifest.chain_id,
      logsDirectory: config.logging.directory,
      dataDirectory: config.data_path,
      p2pPort: config.listen_port,
      rpcPort: config.rpc_port,
    };
  }),
);
const processes = new Processes({ managed: true });
const report = {
  complete: false,
  startedAt: new Date().toISOString(),
  stage,
  chainID: manifest.chain_id,
  coreSHA256: createHash("sha256")
    .update(await readFile(core))
    .digest("hex"),
  scope:
    "Synthetic loopback-only native Ed25519 deployments, four independent ledgers; no Ethereum JSON-RPC or public deployment",
  cases: {},
};
const rpc = async (node, method, params = []) => {
  const response = await fetch(node.rpc, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(5000),
  });
  const value = await response.json();
  if (value.error) throw new Error(value.error.message);
  return value.result;
};
const waitReady = async () => {
  const end = Date.now() + 45000;
  while (Date.now() < end) {
    try {
      if (
        (await Promise.all(nodes.map((n) => rpc(n, "getHealth")))).every(
          (h) => Number(h.finalized_height) > 1,
        )
      )
        return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("New contract stage readiness timed out");
};
try {
  for (const node of nodes) await processes.start(node);
  await waitReady();
  for (const mode of ["erc20", "contracts"]) {
    await run(mode);
    const result = JSON.parse(
      await readFile(join(stage, `${mode}-report.json`), "utf8"),
    );
    assert.equal(result.complete, true);
    assert(
      result.transactions.every(
        (tx) => tx.all_four_finalized && tx.receipt_verified,
      ),
    );
    assert(result.deployments.every((d) => d.code_verified_on_four_nodes));
    report.cases[mode] = {
      passed: true,
      transactions: result.transactions.length,
      deployments: result.deployments.length,
      features: result.features,
    };
    console.log(
      `${mode}: ${result.transactions.length} signed transactions and ${result.deployments.length} deployments finalized on four nodes`,
    );
  }
  const histories = [];
  for (const mode of ["erc20", "contracts"]) {
    const r = JSON.parse(
      await readFile(join(stage, `${mode}-report.json`), "utf8"),
    );
    for (const tx of r.transactions)
      histories.push({
        tx,
        detail: await rpc(nodes[0], "getTransaction", [tx.signature]),
      });
  }
  const anchor = await rpc(nodes[0], "getNodeStatus");
  for (const node of nodes) await processes.stop(node);
  for (const node of nodes) await processes.start(node);
  await waitReady();
  for (const { tx, detail: before } of histories) {
    for (const node of nodes) {
      const detail = await rpc(node, "getTransaction", [tx.signature]);
      assert(detail.found && detail.finalized && !detail.error);
      assert.equal(detail.blockhash, before.blockhash);
      assert.equal(detail.execution_receipt.hash, tx.execution_receipt_hash);
      assert.equal(
        detail.execution_receipt.canonical_base64,
        before.execution_receipt.canonical_base64,
      );
      const block = await rpc(node, "getBlock", [tx.slot]);
      assert.equal(block.state_root, tx.state_root);
      assert.equal(block.receipt_root, tx.receipt_root);
      assert.equal(block.tx_root, tx.tx_root);
    }
  }
  report.cases.managedReopen = {
    passed: true,
    transactions: histories.length,
    replicas: 4,
    finalizedHeightBefore: anchor.finalized_height,
    canonicalReceiptsAndRootsUnchanged: true,
  };
  report.complete = true;
  console.log(
    `Reopen: ${histories.length} canonical receipts and block roots unchanged on four nodes`,
  );
} catch (error) {
  report.error = error.message;
  console.error(error.message);
  process.exitCode = 1;
} finally {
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
  report.allOwnedNodesStoppedAndPortsReleased = true;
  report.finishedAt = new Date().toISOString();
  await writeFile(
    join(stage, "contract-security-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
}
