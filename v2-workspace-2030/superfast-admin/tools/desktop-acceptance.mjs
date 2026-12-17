// Real packaged-core acceptance, no desktop/mouse/keyboard automation.
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ProfileStore } from "../desktop/profiles.mjs";
import { Processes } from "../server/processes.mjs";
import { createAdminServer } from "../server/app.mjs";
import { listenLoopback } from "../server/ports.mjs";
const [rootArg, binaryArg] = process.argv.slice(2);
const root = resolve(rootArg || "");
if (
  !root.replaceAll("\\", "/").includes("/superfast-node/tmp/superfast-stage-")
)
  throw new Error("Acceptance must use a new isolated stage directory");
const binary = resolve(binaryArg || ".local/desktop/bin/superfast-node.exe");
const store = new ProfileStore(join(root, "app-data"), binary);
await store.load();
await mkdir(join(root, "selected-ledgers"));
await store.selectLedgerDirectory(join(root, "selected-ledgers"));
assert.equal(
  store.nodes.length,
  0,
  "Acceptance requires a fresh profile inventory",
);
const imported = await store.import(join(root, "network.json"));
assert.equal(store.nodes.length, 1);
const node = store.nodes[0];
assert.equal(node.id, imported.id);
await store.check(node.id);
const controls = new Processes({ managed: true }),
  service = createAdminServer(store.nodes, { processes: controls });
await listenLoopback(service.server);
const base = `http://127.0.0.1:${service.server.address().port}`;
async function request(action) {
  const res = await fetch(`${base}/api/nodes/${node.id}/${action}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${service.token}` },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
}
async function rpc(method) {
  const response = await fetch(node.rpc, {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
    signal: AbortSignal.timeout(1000),
  });
  const result = await response.json();
  if (result.error) throw new Error(result.error.message);
  return result.result;
}
async function waitOnline() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      return await rpc("getNodeStatus");
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Node never reached RPC readiness");
}
const report = {
  importWithoutAutoStart: true,
  configurationCheck: true,
  cycles: [],
};
try {
  assert.equal(controls.status(node).owned, false);
  // A foreign process on the selected port must remain untouched.
  const blocker = createServer((socket) => socket.resume());
  await new Promise((resolve) =>
    blocker.listen(Number(new URL(node.rpc).port), "127.0.0.1", resolve),
  );
  await assert.rejects(
    request("start"),
    /EADDRINUSE|address already in use|占用/,
  );
  assert.equal(controls.status(node).owned, false);
  await new Promise((resolve) => blocker.close(resolve));
  report.portConflictRejected = true;
  await request("start");
  const canceled = await request("stop");
  assert.equal(
    canceled.state,
    "stopped",
    canceled.error || "Cancel during startup must not be reported as a crash",
  );
  assert.equal(canceled.error, undefined);
  report.cancelDuringStartupIsClean = true;
  let identity;
  for (let cycle = 0; cycle < 2; cycle++) {
    const started = await request("start");
    assert.equal(started.owned, true);
    const status = await waitOnline();
    assert.equal(status.chain_id, node.chainID);
    if (identity) assert.equal(status.chain_identity_hash, identity);
    identity = status.chain_identity_hash;
    await assert.rejects(request("start"), /在线|已启动/);
    const stopped = await request("stop");
    assert.equal(stopped.owned, false);
    assert.equal(stopped.state, "stopped");
    assert.equal(stopped.error, undefined);
    const probe = createServer();
    await new Promise((resolve, reject) => {
      probe.once("error", reject);
      probe.listen(Number(new URL(node.rpc).port), "127.0.0.1", resolve);
    });
    await new Promise((resolve) => probe.close(resolve));
    report.cycles.push({
      cycle,
      ready: true,
      gracefulExit: true,
      rpcPortReleased: true,
      chainIdentityPreserved: true,
    });
  }
  const log = await readFile(join(node.logsDirectory, "node.log"), "utf8");
  assert(log.includes("superfast node shutdown requested"));
  report.durableShutdownLog = true;
  const parent = spawn(
    process.execPath,
    [
      fileURLToPath(new URL("./fixtures/desktop-parent.mjs", import.meta.url)),
      binary,
      node.configPath,
    ],
    {
      windowsHide: true,
      shell: false,
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    },
  );
  try {
    const pid = await new Promise((resolve, reject) => {
      parent.once("message", (message) => resolve(message.pid));
      parent.once("error", reject);
      parent.once("exit", (code) =>
        reject(new Error(`Acceptance parent exited early: ${code}`)),
      );
    });
    await waitOnline();
    const exited = new Promise((resolve) => parent.once("exit", resolve));
    parent.send("exit-parent");
    await exited;
    let alive = true;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      try {
        process.kill(pid, 0);
      } catch {
        alive = false;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(alive, false, "Orphaned managed node survived parent exit");
    // EOF may arrive while node.start is still completing, before its steady
    // state log message. Observe child exit and actual ledger reopen instead
    // of relying on that message's timing.
    await request("start");
    const recovered = await waitOnline();
    assert.equal(recovered.chain_identity_hash, identity);
    const recoveryStop = await request("stop");
    assert.equal(recoveryStop.state, "stopped");
    report.parentExitStopsOwnedNode = true;
    report.ledgerReopensAfterParentExit = true;
  } finally {
    if (parent.connected) parent.disconnect();
  }
  const reopened = new ProfileStore(join(root, "app-data"), binary);
  await reopened.load();
  assert.equal(reopened.nodes.length, 1);
  assert.equal(reopened.nodes[0].configPath, node.configPath);
  report.profileSurvivesRestart = true;
  report.passed = true;
  report.at = new Date().toISOString();
  await writeFile(
    join(root, "desktop-acceptance.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await service.close();
}
