// Real core/launcher acceptance. No installer execution or desktop automation.
import assert from "node:assert/strict";
import { mkdir, copyFile, readFile, writeFile, access } from "node:fs/promises";
import { resolve, join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { ProfileStore } from "../desktop/profiles.mjs";
import { NodeLauncher } from "../desktop/network.mjs";
import { Processes } from "../server/processes.mjs";
import { WalletVault } from "../desktop/wallets.mjs";
import { randomBytes } from "node:crypto";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const core = resolve(project, "../superfast-node");
const root = resolve(process.argv[2] || "");
if (
  dirname(root) !== join(core, "tmp") ||
  !basename(root).startsWith("superfast-stage-")
)
  throw new Error(
    "Only a fresh isolated superfast-node/tmp/superfast-stage-* is accepted",
  );
const installed = join(root, "自选安装目录 带空格", "runtime");
await mkdir(installed, { recursive: true });
const binary = join(installed, "superfast-node.exe");
await copyFile(
  resolve(
    process.argv[3] || join(project, ".local/desktop/bin/superfast-node.exe"),
  ),
  binary,
);
const data = join(root, "独立节点数据 带空格");
const store = new ProfileStore(data, binary);
await store.load();
const ledgerLocation = join(root, "用户选择账本盘 带空格");
await mkdir(ledgerLocation);
await store.selectLedgerDirectory(ledgerLocation);
assert.equal(store.nodes.length, 0);
const controls = new Processes({ managed: true });
const unassigned = new NodeLauncher(
  store,
  controls,
  join(root, "missing-network.json"),
);
await assert.rejects(unassigned.run(), /网络尚未开放/);
assert.equal(store.nodes.length, 0);
const launcher = new NodeLauncher(store, controls, join(root, "network.json"));
assert.equal((await launcher.network()).available, true);
assert.equal(
  store.nodes.length,
  0,
  "Opening the panel must not create/start a node",
);
const report = {
  complete: false,
  networkAbsentCreatesNoNode: true,
  noAutomaticStart: true,
  customPathContainsSpacesAndChinese: true,
  noGoOrExternalNodeOnChildPath: true,
  cycles: [],
};
// No core process or RPC listener has been started at this point.
const walletVault = new WalletVault(join(root, "offline-wallet-only"));
const walletPassword = randomBytes(24).toString("base64");
const wallet = await walletVault.create({
  name: "Isolated offline account",
  password: walletPassword,
});
const encryptedBackup = join(root, "isolated-encrypted-wallet-backup.json");
await writeFile(encryptedBackup, await walletVault.backup(wallet.id), {
  flag: "wx",
  mode: 0o600,
});
const restoredWalletVault = new WalletVault(
  join(root, "offline-wallet-restored"),
);
const restoredWallet = await restoredWalletVault.importFile(
  encryptedBackup,
  walletPassword,
);
assert.equal(restoredWallet.publicKey, wallet.publicKey);
assert.equal(restoredWallet.address, wallet.address);
assert.equal(store.nodes.length, 0);
report.walletCreatedAndRecoveredBeforeAnyNodeStarted = true;
report.walletRendererMetadataContainsNoSecret =
  Object.keys(wallet).sort().join(",") ===
  "address,createdAt,id,name,publicKey,recoveryKind";
const pathKey =
  Object.keys(process.env).find((key) => key.toLowerCase() === "path") ||
  "PATH";
const originalPath = process.env[pathKey];
process.env[pathKey] =
  `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}`;
async function status(node) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(node.rpc, {
        method: "POST",
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getNodeStatus",
          params: [],
        }),
        signal: AbortSignal.timeout(1000),
      });
      const reply = await response.json();
      if (reply.result) return reply.result;
    } catch {
      /* wait for this owned node's RPC readiness */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Owned node did not reach RPC readiness");
}
try {
  const first = await Promise.all([launcher.run(), launcher.run()]);
  assert.equal(first[0].id, first[1].id);
  assert.equal(store.nodes.length, 1);
  report.concurrentClicksUseOneProfileAndProcess = true;
  const node = store.nodes[0];
  assert(node.dataDirectory.startsWith(ledgerLocation));
  assert(!node.dataDirectory.startsWith(data));
  report.ledgerStoredOutsideAppData = true;
  const before = await status(node);
  assert.equal(before.chain_id, node.chainID);
  assert.equal(controls.status(node).owned, true);
  const { configPath, logsDirectory } = node;
  await controls.stop(node);
  assert.equal(controls.status(node).state, "stopped");
  report.cycles.push({ ready: true, stoppedGracefully: true });
  const reopened = new ProfileStore(data, binary);
  await reopened.load();
  assert.equal(reopened.nodes.length, 1);
  assert.equal(reopened.ledgerDirectory, store.ledgerDirectory);
  assert.equal(reopened.nodes[0].dataDirectory, node.dataDirectory);
  report.ledgerSelectionSurvivesRestart = true;
  assert.equal(reopened.nodes[0].configPath, configPath);
  const restart = new NodeLauncher(
    reopened,
    controls,
    join(root, "missing-network.json"),
  );
  const result = await restart.run();
  assert.equal(result.id, node.id);
  const after = await status(node);
  assert.equal(after.chain_identity_hash, before.chain_identity_hash);
  await controls.stop(node);
  report.cycles.push({
    ready: true,
    stoppedGracefully: true,
    savedProfileReusedWithoutNetworkReimport: true,
  });
  const log = await readFile(join(logsDirectory, "node.log"), "utf8");
  assert(log.includes("superfast node shutdown requested"));
  report.durableShutdownLog = true;
  await access(configPath);
  const config = JSON.parse(await readFile(configPath, "utf8"));
  assert(config.data_path.startsWith(ledgerLocation));
  await access(join(node.dataDirectory, "CURRENT"));
  report.realLedgerFilesPersistedAtSelectedLocation = true;
  report.ports = [config.rpc_port, config.listen_port];
  for (const port of report.ports) {
    const probe = createServer();
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(Number(port), "127.0.0.1", resolve);
    });
    await new Promise((resolve) => probe.close(resolve));
  }
  report.allPortsReleased = true;
  report.complete = true;
  report.checkedAt = new Date().toISOString();
  report.scope =
    "Fresh isolated full node and real current core, no validator network/finality claim; no installer execution or desktop input/render automation.";
  await writeFile(
    join(root, "launcher-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  process.env[pathKey] = originalPath;
  await controls.close(store.nodes);
}
